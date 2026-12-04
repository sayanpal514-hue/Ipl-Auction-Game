import { Router } from 'express';
import crypto from 'node:crypto';
import type { Server } from 'socket.io';
import { FRANCHISES, type RoomSettings } from '@ipl/shared';
import type { DbClient } from '../db';
import type { AuctionEngine } from '../auction/engine';

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return code;
}

export function createRoomsRouter(db: DbClient, engine: AuctionEngine, io: Server) {
  const router = Router();

  // POST /api/rooms -> create room, return 6-char code
  router.post('/', async (req, res) => {
    try {
      const body = req.body || {};
      const settings: RoomSettings = {
        maxTeams: Math.min(10, Math.max(2, Number(body.maxTeams ?? 10))),
        purseLakhs: Math.min(12000, Math.max(2000, Number(body.purseLakhs ?? 10000))),
        timerSecs: Math.min(30, Math.max(10, Number(body.timerSecs ?? 15))),
        rtmEnabled: Boolean(body.rtmEnabled ?? false),
        overseasCap: Math.min(8, Math.max(4, Number(body.overseasCap ?? 8))),
        maxSquad: Math.min(25, Math.max(20, Number(body.maxSquad ?? 25))),
        selectedSets: Array.isArray(body.selectedSets) ? body.selectedSets.map(Number) : [],
        roleFilter: Array.isArray(body.roleFilter) ? body.roleFilter : undefined,
        countryFilter: Array.isArray(body.countryFilter) ? body.countryFilter : undefined,
      };

      let code = generateRoomCode();
      for (let i = 0; i < 5; i++) {
        const exists = await db.getRoomByCode(code);
        if (!exists) break;
        code = generateRoomCode();
      }

      const room = await db.createRoom(code, settings);
      res.status(201).json({ room });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to create room' });
    }
  });

  // GET /api/rooms/:code -> full room state (teams, settings, status, live auction + timer)
  router.get('/:code', async (req, res) => {
    try {
      const state = await engine.getRoomFullState(req.params.code);
      if (!state) return res.status(404).json({ error: 'Room not found' });
      res.json(state);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to get room state' });
    }
  });

  // POST /api/rooms/:code/join -> join as team (pick franchise) or spectator
  router.post('/:code/join', async (req, res) => {
    try {
      const code = req.params.code.toUpperCase();
      const room = await db.getRoomByCode(code);
      if (!room) return res.status(404).json({ error: 'Room not found' });
      if (room.status === 'ended') {
        return res.status(400).json({ error: 'Auction has already ended' });
      }

      const { playerId, displayName, franchise, role } = req.body || {};
      if (!playerId || !displayName?.trim()) {
        return res.status(400).json({ error: 'playerId and displayName are required' });
      }

      if (role === 'spectator' || !franchise) {
        await engine.addSpectator(code, playerId, displayName.trim());
        const state = await engine.getRoomFullState(code);
        io.to(code).emit('room:player_update', { players: state?.teams || [], spectators: state?.spectators || [] });
        return res.json({ role: 'spectator', state });
      }

      const validFranchise = FRANCHISES.find((f) => f.name === franchise);
      if (!validFranchise) {
        return res.status(400).json({ error: 'Invalid IPL franchise' });
      }

      const existingTeams = await db.listRoomTeams(room.id);
      const alreadyOwn = existingTeams.find((t) => t.playerId === playerId);
      if (!alreadyOwn && existingTeams.length >= room.settings.maxTeams) {
        return res.status(400).json({ error: `Room is full (max ${room.settings.maxTeams} teams)` });
      }

      const isFirstTeam = existingTeams.length === 0;
      const team = await db.upsertRoomTeam({
        roomId: room.id,
        franchise: validFranchise.name,
        displayName: displayName.trim(),
        playerId,
        purseRem: room.settings.purseLakhs,
        isHost: alreadyOwn ? alreadyOwn.isHost : isFirstTeam,
        isAuctioneer: alreadyOwn ? alreadyOwn.isAuctioneer : isFirstTeam,
      });

      await db.touchRoomActivity(room.id);
      const state = await engine.getRoomFullState(code);
      io.to(code).emit('room:player_update', { players: state?.teams || [], spectators: state?.spectators || [] });

      res.json({ role: 'team', team, state });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Failed to join room' });
    }
  });

  // PATCH /api/rooms/:code/start -> host starts auction
  router.patch('/:code/start', async (req, res) => {
    try {
      const code = req.params.code.toUpperCase();
      const room = await db.getRoomByCode(code);
      if (!room) return res.status(404).json({ error: 'Room not found' });

      const { playerId } = req.body || {};
      const teams = await db.listRoomTeams(room.id);
      if (teams.length < 2) {
        return res.status(400).json({ error: 'At least 2 teams must join before starting' });
      }

      const caller = teams.find((t) => t.playerId === playerId);
      if (!caller || !caller.isHost) {
        return res.status(403).json({ error: 'Only the host can start the auction' });
      }

      await db.updateRoomStatus(room.id, 'active');
      const state = await engine.getRoomFullState(code);
      io.to(code).emit('auction:started', { state });
      res.json({ state });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to start auction' });
    }
  });

  // PATCH /api/rooms/:code/end -> host/auctioneer ends auction
  router.patch('/:code/end', async (req, res) => {
    try {
      const code = req.params.code.toUpperCase();
      const room = await db.getRoomByCode(code);
      if (!room) return res.status(404).json({ error: 'Room not found' });

      const { playerId } = req.body || {};
      const teams = await db.listRoomTeams(room.id);
      const caller = teams.find((t) => t.playerId === playerId);
      if (!caller || (!caller.isHost && !caller.isAuctioneer)) {
        return res.status(403).json({ error: 'Only host/auctioneer can end auction' });
      }

      const results = await engine.endAuction(code);
      res.json({ results });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to end auction' });
    }
  });

  // POST /api/rooms/:code/claim-host -> claim host after 30s disconnect
  router.post('/:code/claim-host', async (req, res) => {
    try {
      const { playerId } = req.body || {};
      if (!playerId) return res.status(400).json({ error: 'playerId required' });
      const team = await engine.claimHost(req.params.code, playerId);
      res.json({ team });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Cannot claim host' });
    }
  });

  // GET /api/rooms/:code/squads -> all teams + their players
  router.get('/:code/squads', async (req, res) => {
    try {
      const room = await db.getRoomByCode(req.params.code.toUpperCase());
      if (!room) return res.status(404).json({ error: 'Room not found' });
      const teams = await db.listRoomTeams(room.id);
      const squads = await db.listSquadEntries(room.id);
      const result = teams.map((t) => ({
        ...t,
        players: squads.filter((s) => s.teamId === t.id),
      }));
      res.json({ teams: result });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to fetch squads' });
    }
  });

  // GET /api/rooms/:code/results -> final scoreboard
  router.get('/:code/results', async (req, res) => {
    try {
      const results = await engine.getResults(req.params.code);
      if (!results) return res.status(404).json({ error: 'Room not found' });
      res.json(results);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to fetch results' });
    }
  });

  // GET /api/rooms/:code/history -> full bid log
  router.get('/:code/history', async (req, res) => {
    try {
      const room = await db.getRoomByCode(req.params.code.toUpperCase());
      if (!room) return res.status(404).json({ error: 'Room not found' });
      const bids = await db.listAuctionBids(room.id);
      res.json({ bids });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to fetch bid history' });
    }
  });

  // POST /api/rooms/:code/players -> add custom player (host only)
  router.post('/:code/players', async (req, res) => {
    try {
      const code = req.params.code.toUpperCase();
      const room = await db.getRoomByCode(code);
      if (!room) return res.status(404).json({ error: 'Room not found' });

      const { playerId, player } = req.body || {};
      const teams = await db.listRoomTeams(room.id);
      const caller = teams.find((t) => t.playerId === playerId);
      if (!caller || !caller.isHost) {
        return res.status(403).json({ error: 'Only the host can add custom players' });
      }

      if (!player?.firstName || !player?.lastName || !player?.country || !player?.specialism || !player?.reservePrice) {
        return res.status(400).json({ error: 'Missing required player fields' });
      }

      const created = await db.addCustomPlayer(room.id, {
        firstName: String(player.firstName).trim(),
        lastName: String(player.lastName).trim(),
        country: String(player.country).trim(),
        stateAssociation: player.stateAssociation || null,
        dob: player.dob || null,
        age: Number(player.age || 24),
        specialism: player.specialism,
        battingStyle: player.battingStyle || 'RHB',
        bowlingStyle: player.bowlingStyle || null,
        testCaps: Number(player.testCaps || 0),
        odiCaps: Number(player.odiCaps || 0),
        t20Caps: Number(player.t20Caps || 0),
        iplCaps: Number(player.iplCaps || 0),
        ipl2026Team: player.ipl2026Team || null,
        ipl2026Caps: Number(player.ipl2026Caps || 0),
        cappedStatus: player.cappedStatus || 'Uncapped',
        reservePrice: Number(player.reservePrice),
        setNo: 40,
        setCode: 'CUSTOM',
      });

      res.status(201).json({ player: created });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to add custom player' });
    }
  });

  return router;
}
