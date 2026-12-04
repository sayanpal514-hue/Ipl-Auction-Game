import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createDbClient } from '../db';
import { createRedisStore } from '../redis';
import { AuctionEngine } from '../auction/engine';

test('AuctionEngine & DB: 282 players seed, room flow, bid validation, RTM & results', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipl-test-'));
  const origCwd = process.cwd();
  process.chdir(tmpDir);

  // Copy players_seed.json to tmpDir so SqliteDbClient finds it
  const seedSrc = path.resolve(origCwd, '../../players_seed.json');
  const altSrc = path.resolve(origCwd, 'players_seed.json');
  const actualSrc = fs.existsSync(seedSrc) ? seedSrc : altSrc;
  fs.copyFileSync(actualSrc, path.join(tmpDir, 'players_seed.json'));

  const db = createDbClient();
  await db.init();
  const redis = createRedisStore();
  const engine = new AuctionEngine(db, redis);

  try {
    // 1. Verify all 282 players seeded
    const allPlayers = await db.listPlayers();
    assert.equal(allPlayers.length, 282, 'Should seed exact 282 players');

    const batters = await db.listPlayers({ role: 'BATTER', country: 'India', capped: 'Uncapped' });
    assert.ok(batters.length > 0, 'Should filter Indian uncapped batters');

    // 2. Create room
    const room = await db.createRoom('IPL999', {
      maxTeams: 4,
      purseLakhs: 1000, // ₹10 Cr
      timerSecs: 15,
      rtmEnabled: true,
      overseasCap: 1,
      maxSquad: 3,
      selectedSets: [],
    });

    // 3. Join 2 teams: DC (host) & MI
    const dc = await db.upsertRoomTeam({
      roomId: room.id,
      franchise: 'Delhi Capitals',
      displayName: 'HostDC',
      playerId: '11111111-1111-1111-1111-111111111111',
      purseRem: 1000,
      isHost: true,
      isAuctioneer: true,
    });
    const mi = await db.upsertRoomTeam({
      roomId: room.id,
      franchise: 'Mumbai Indians',
      displayName: 'BidderMI',
      playerId: '22222222-2222-2222-2222-222222222222',
      purseRem: 1000,
      isHost: false,
      isAuctioneer: false,
    });

    await db.updateRoomStatus(room.id, 'active');

    // 4. Nominate Karun Nair (India, DC 2026 team, reservePrice 75L)
    const karun = allPlayers.find((p) => p.firstName === 'Karun' && p.lastName === 'Nair')!;
    assert.ok(karun, 'Karun Nair should exist in 282 players');

    await engine.nominatePlayer('IPL999', dc.playerId, karun.id);

    // Reject bid below reserve price
    await assert.rejects(
      () => engine.placeBid('IPL999', mi.id, 50, mi.playerId),
      /Minimum valid bid is ₹75L/
    );

    // Valid opening bid by MI at 75L
    const bid1 = await engine.placeBid('IPL999', mi.id, 75, mi.playerId);
    assert.equal(bid1.amount, 75);

    // Reject MI outbidding itself
    await assert.rejects(
      () => engine.placeBid('IPL999', mi.id, 95, mi.playerId),
      /already holds the highest bid/
    );

    // Confirm SOLD -> triggers RTM window for DC (Karun Nair's 2026 team is DC!)
    await engine.confirmSold('IPL999', dc.playerId);
    const stateDuringRtm = await engine.getRoomFullState('IPL999');
    assert.ok(stateDuringRtm?.auction.rtmWindow?.active, 'RTM window should be active for DC');
    assert.equal(stateDuringRtm?.auction.rtmWindow?.rtmTeamId, dc.id);

    // DC claims RTM!
    await engine.claimRtm('IPL999', dc.id, dc.playerId);
    const afterRtm = await engine.getRoomFullState('IPL999');
    const dcAfter = afterRtm!.teams.find((t) => t.id === dc.id)!;
    assert.equal(dcAfter.purseRem, 925);
    assert.equal(dcAfter.squadCount, 1);

    // 5. Overseas cap test (overseasCap = 1)
    const overseas1 = allPlayers.find((p) => p.firstName === 'Bevon' && p.lastName === 'Jacobs')!;
    const overseas2 = allPlayers.find((p) => p.firstName === 'Daryl' && p.lastName === 'Mitchell')!;
    await engine.nominatePlayer('IPL999', dc.playerId, overseas1.id);
    await engine.placeBid('IPL999', mi.id, overseas1.reservePrice, mi.playerId);
    await engine.confirmSold('IPL999', dc.playerId);

    // Now MI has 1 overseas player, so MI cannot bid on overseas2
    await engine.nominatePlayer('IPL999', dc.playerId, overseas2.id);
    await assert.rejects(
      () => engine.placeBid('IPL999', mi.id, overseas2.reservePrice, mi.playerId),
      /Overseas cap/
    );

    // Mark overseas2 UNSOLD
    await engine.markUnsold('IPL999', dc.playerId);

    const results = await engine.endAuction('IPL999');
    assert.ok(results);
    assert.equal(results.roomCode, 'IPL999');
    assert.equal(results.leaderboard.length, 2);
  } finally {
    engine.stopAll();
    await redis.close();
    await db.close();
    process.chdir(origCwd);
  }
});
