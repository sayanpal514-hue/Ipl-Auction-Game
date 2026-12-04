import type { Server } from 'socket.io';
import {
  getFranchiseByNameOrShort,
  isOverseas,
  type AuctionBid,
  type LiveAuctionState,
  type Player,
  type RoomFullState,
  type RoomTeam,
  type RtmWindowState,
} from '@ipl/shared';
import type { DbClient, DbRoom } from '../db';
import type { RedisStore } from '../redis';

interface RoomRuntime {
  room: DbRoom;
  currentPlayer: Player | null;
  currentBid: number;
  highestTeamId: string | null;
  highestFranchise: string | null;
  expiresAt: number | null;
  rtmWindow: (RtmWindowState & { expiresAt: number }) | null;
  soldPlayerIds: Set<string>;
  unsoldPoolIds: Set<string>;
  bidsForCurrent: AuctionBid[];
  spectators: Map<string, { playerId: string; displayName: string }>;
  connectedPlayerIds: Set<string>;
  hostDisconnectedAt: number | null;
  tickInterval: NodeJS.Timeout | null;
}

export class AuctionEngine {
  private runtimes = new Map<string, RoomRuntime>();
  private idleSweepInterval: NodeJS.Timeout | null = null;

  constructor(
    private db: DbClient,
    private redis: RedisStore,
    private io?: Server
  ) {}

  setIo(io: Server) {
    this.io = io;
  }

  startIdleSweeper() {
    if (this.idleSweepInterval) return;
    this.idleSweepInterval = setInterval(async () => {
      try {
        const twoHoursMs = 2 * 60 * 60 * 1000;
        const idleRooms = await this.db.listIdleActiveRooms(twoHoursMs);
        for (const r of idleRooms) {
          await this.endAuction(r.code);
        }
      } catch (err) {
        console.error('[AuctionEngine] Idle sweep error:', err);
      }
    }, 60_000);
  }

  stopAll() {
    if (this.idleSweepInterval) {
      clearInterval(this.idleSweepInterval);
      this.idleSweepInterval = null;
    }
    for (const rt of this.runtimes.values()) {
      if (rt.tickInterval) clearInterval(rt.tickInterval);
    }
    this.runtimes.clear();
  }

  private async ensureRuntime(code: string): Promise<RoomRuntime> {
    const upper = code.toUpperCase();
    let rt = this.runtimes.get(upper);
    if (rt) return rt;

    const room = await this.db.getRoomByCode(upper);
    if (!room) throw new Error('Room not found');

    const squads = await this.db.listSquadEntries(room.id);
    const bids = await this.db.listAuctionBids(room.id);
    const soldIds = new Set(squads.map((s) => s.playerId));
    const unsoldIds = new Set<string>();
    for (const b of bids) {
      if (b.status === 'unsold' && !soldIds.has(b.playerId)) {
        unsoldIds.add(b.playerId);
      }
    }

    rt = {
      room,
      currentPlayer: null,
      currentBid: 0,
      highestTeamId: null,
      highestFranchise: null,
      expiresAt: null,
      rtmWindow: null,
      soldPlayerIds: soldIds,
      unsoldPoolIds: unsoldIds,
      bidsForCurrent: [],
      spectators: new Map(),
      connectedPlayerIds: new Set(),
      hostDisconnectedAt: null,
      tickInterval: null,
    };
    this.runtimes.set(upper, rt);
    return rt;
  }

  async getRemainingSeconds(code: string): Promise<number> {
    const upper = code.toUpperCase();
    const raw = await this.redis.get(`timer:${upper}`);
    if (!raw) return 0;
    const expiresAt = Number(raw);
    if (!Number.isFinite(expiresAt)) return 0;
    return Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
  }

  async getRoomFullState(code: string): Promise<RoomFullState | null> {
    const upper = code.toUpperCase();
    const room = await this.db.getRoomByCode(upper);
    if (!room) return null;
    const rt = await this.ensureRuntime(upper);
    rt.room = room;

    const teams = await this.db.listRoomTeams(room.id);
    const squads = await this.db.listSquadEntries(room.id);
    const enrichedTeams: RoomTeam[] = teams.map((t) => {
      const teamSquad = squads.filter((s) => s.teamId === t.id);
      return {
        ...t,
        squadCount: teamSquad.length,
        overseasCount: teamSquad.filter((s) => isOverseas(s.player?.country)).length,
      };
    });

    const secondsLeft = rt.rtmWindow
      ? Math.max(0, Math.ceil((rt.rtmWindow.expiresAt - Date.now()) / 1000))
      : await this.getRemainingSeconds(upper);

    const auction: LiveAuctionState = {
      currentPlayer: rt.currentPlayer,
      currentBid: rt.currentBid,
      highestTeamId: rt.highestTeamId,
      highestFranchise: rt.highestFranchise,
      secondsLeft,
      expiresAt: rt.rtmWindow ? rt.rtmWindow.expiresAt : rt.expiresAt,
      rtmWindow: rt.rtmWindow
        ? {
            active: rt.rtmWindow.active,
            rtmTeamId: rt.rtmWindow.rtmTeamId,
            rtmFranchise: rt.rtmWindow.rtmFranchise,
            winningTeamId: rt.rtmWindow.winningTeamId,
            winningFranchise: rt.rtmWindow.winningFranchise,
            amount: rt.rtmWindow.amount,
            secondsLeft,
          }
        : null,
      soldPlayerIds: Array.from(rt.soldPlayerIds),
      unsoldPoolIds: Array.from(rt.unsoldPoolIds),
      bidsForCurrent: rt.bidsForCurrent,
    };

    return {
      id: room.id,
      code: room.code,
      status: room.status,
      settings: room.settings,
      createdAt: room.createdAt,
      teams: enrichedTeams,
      spectators: Array.from(rt.spectators.values()),
      hostDisconnectedAt: rt.hostDisconnectedAt,
      auction,
    };
  }

  async addSpectator(code: string, playerId: string, displayName: string) {
    const rt = await this.ensureRuntime(code);
    rt.spectators.set(playerId, { playerId, displayName });
  }

  async markConnected(code: string, playerId: string) {
    const rt = await this.ensureRuntime(code);
    rt.connectedPlayerIds.add(playerId);
    const teams = await this.db.listRoomTeams(rt.room.id);
    const host = teams.find((t) => t.isHost);
    if (host && host.playerId === playerId) {
      rt.hostDisconnectedAt = null;
    }
  }

  async markDisconnected(code: string, playerId: string) {
    const rt = await this.ensureRuntime(code);
    rt.connectedPlayerIds.delete(playerId);
    const teams = await this.db.listRoomTeams(rt.room.id);
    const host = teams.find((t) => t.isHost);
    if (host && host.playerId === playerId) {
      rt.hostDisconnectedAt = Date.now();
      this.io?.to(code.toUpperCase()).emit('room:host_disconnected', {
        hostDisconnectedAt: rt.hostDisconnectedAt,
      });
    }
  }

  async claimHost(code: string, playerId: string): Promise<RoomTeam> {
    const rt = await this.ensureRuntime(code);
    const teams = await this.db.listRoomTeams(rt.room.id);
    const requester = teams.find((t) => t.playerId === playerId);
    if (!requester) throw new Error('Only a team owner in the room can claim host');

    if (rt.hostDisconnectedAt && Date.now() - rt.hostDisconnectedAt < 30_000) {
      throw new Error('Must wait 30 seconds after host disconnects before claiming host');
    }

    await this.db.setTeamHost(rt.room.id, requester.id);
    rt.hostDisconnectedAt = null;
    const updatedTeams = await this.db.listRoomTeams(rt.room.id);
    this.io?.to(code.toUpperCase()).emit('room:player_update', { players: updatedTeams });
    return updatedTeams.find((t) => t.id === requester.id)!;
  }

  private startTimerLoop(code: string, rt: RoomRuntime) {
    if (rt.tickInterval) clearInterval(rt.tickInterval);
    const upper = code.toUpperCase();

    rt.tickInterval = setInterval(async () => {
      try {
        if (rt.rtmWindow) {
          const left = Math.max(0, Math.ceil((rt.rtmWindow.expiresAt - Date.now()) / 1000));
          this.io?.to(upper).emit('auction:timer', { secondsLeft: left, isRtm: true });
          if (left <= 0) {
            await this.finalizeSale(upper, rt, rt.rtmWindow.winningTeamId, rt.rtmWindow.amount, false);
          }
          return;
        }

        if (!rt.currentPlayer || !rt.expiresAt) return;
        const left = Math.max(0, Math.ceil((rt.expiresAt - Date.now()) / 1000));
        this.io?.to(upper).emit('auction:timer', { secondsLeft: left, isRtm: false });

        if (left <= 0) {
          await this.handleTimerExpired(upper, rt);
        }
      } catch (err) {
        console.error(`[AuctionEngine:${upper}] Timer tick error:`, err);
      }
    }, 1000);
  }

  private async setRoomTimer(code: string, rt: RoomRuntime, seconds: number) {
    const upper = code.toUpperCase();
    const expiresAt = Date.now() + seconds * 1000;
    rt.expiresAt = expiresAt;
    await this.redis.set(`timer:${upper}`, String(expiresAt), seconds + 5);
  }

  async nominatePlayer(code: string, requesterPlayerId: string, playerId: string): Promise<Player> {
    const upper = code.toUpperCase();
    const rt = await this.ensureRuntime(upper);
    const room = await this.db.getRoomByCode(upper);
    if (!room) throw new Error('Room not found');
    rt.room = room;

    if (room.status !== 'active') throw new Error('Auction is not active');
    if (rt.currentPlayer) throw new Error('A player is already on the block');

    const teams = await this.db.listRoomTeams(room.id);
    const caller = teams.find((t) => t.playerId === requesterPlayerId);
    if (!caller || (!caller.isAuctioneer && !caller.isHost)) {
      throw new Error('Only the auctioneer or host can nominate players');
    }

    const player = await this.db.getPlayerById(playerId);
    if (!player) throw new Error('Player not found');
    if (rt.soldPlayerIds.has(player.id)) throw new Error('Player is already sold');

    rt.unsoldPoolIds.delete(player.id);
    rt.currentPlayer = player;
    rt.currentBid = 0;
    rt.highestTeamId = null;
    rt.highestFranchise = null;
    rt.rtmWindow = null;
    rt.bidsForCurrent = [];

    await this.db.touchRoomActivity(room.id);
    await this.setRoomTimer(upper, rt, room.settings.timerSecs);
    this.startTimerLoop(upper, rt);

    this.io?.to(upper).emit('auction:player_nominated', player);
    this.io?.to(upper).emit('auction:timer', { secondsLeft: room.settings.timerSecs, isRtm: false });
    return player;
  }

  async placeBid(
    code: string,
    teamId: string,
    amount: number,
    requesterPlayerId?: string
  ): Promise<{ teamId: string; amount: number; remainingPurse: number; franchise: string }> {
    const upper = code.toUpperCase();
    const lockKey = `lock:bid:${upper}`;
    const acquired = await this.redis.setNX(lockKey, teamId, 1500);
    if (!acquired) {
      throw new Error('Another bid is being processed, please retry');
    }

    try {
      const rt = await this.ensureRuntime(upper);
      const room = await this.db.getRoomByCode(upper);
      if (!room || room.status !== 'active') throw new Error('Auction is not active');
      rt.room = room;

      if (!rt.currentPlayer) throw new Error('No player currently nominated');
      if (rt.rtmWindow) throw new Error('RTM window is active; bidding is closed');

      const team = await this.db.getRoomTeamById(teamId);
      if (!team || team.roomId !== room.id) throw new Error('Team not found in room');
      if (requesterPlayerId && team.playerId !== requesterPlayerId) {
        throw new Error('You can only bid for your own team');
      }

      const player = rt.currentPlayer;
      // Rule: Auto-pass if purse_rem < player.reservePrice
      if (team.purseRem < player.reservePrice) {
        throw new Error('Team purse is below reserve price (auto-locked)');
      }

      // Rule: Squad size & overseas cap check
      const squads = await this.db.listSquadEntries(room.id);
      const teamSquad = squads.filter((s) => s.teamId === team.id);
      if (teamSquad.length >= room.settings.maxSquad) {
        throw new Error(`Squad limit (${room.settings.maxSquad}) reached`);
      }
      if (isOverseas(player.country)) {
        const overseasCount = teamSquad.filter((s) => isOverseas(s.player?.country)).length;
        if (overseasCount >= room.settings.overseasCap) {
          throw new Error(`Overseas cap (${room.settings.overseasCap}) reached`);
        }
      }

      if (rt.highestTeamId === team.id) {
        throw new Error('Your team already holds the highest bid');
      }

      const minRequired = rt.highestTeamId ? rt.currentBid + 20 : player.reservePrice;
      if (!Number.isFinite(amount) || amount < minRequired) {
        throw new Error(`Minimum valid bid is ₹${minRequired}L`);
      }
      if (team.purseRem < amount) {
        throw new Error('Insufficient remaining purse');
      }

      rt.currentBid = amount;
      rt.highestTeamId = team.id;
      rt.highestFranchise = team.franchise;

      const bidRecord = await this.db.addAuctionBid({
        roomId: room.id,
        playerId: player.id,
        teamId: team.id,
        amount,
        status: 'bid',
      });
      bidRecord.franchise = team.franchise;
      bidRecord.displayName = team.displayName;
      rt.bidsForCurrent.unshift(bidRecord);

      await this.db.touchRoomActivity(room.id);
      await this.setRoomTimer(upper, rt, room.settings.timerSecs);

      const payload = {
        teamId: team.id,
        franchise: team.franchise,
        amount,
        remainingPurse: team.purseRem,
        bid: bidRecord,
      };
      this.io?.to(upper).emit('auction:bid_placed', payload);
      this.io?.to(upper).emit('auction:timer', { secondsLeft: room.settings.timerSecs, isRtm: false });
      return payload;
    } finally {
      await this.redis.del(lockKey);
    }
  }

  private async handleTimerExpired(code: string, rt: RoomRuntime) {
    if (!rt.currentPlayer) return;
    if (!rt.highestTeamId) {
      await this.markUnsoldInternal(code, rt);
      return;
    }

    // Check RTM eligibility
    if (rt.room.settings.rtmEnabled && rt.currentPlayer.ipl2026Team) {
      const origFranchise = getFranchiseByNameOrShort(rt.currentPlayer.ipl2026Team);
      if (origFranchise) {
        const teams = await this.db.listRoomTeams(rt.room.id);
        const rtmTeam = teams.find(
          (t) => t.franchise.toLowerCase() === origFranchise.name.toLowerCase()
        );
        if (rtmTeam && rtmTeam.id !== rt.highestTeamId && rtmTeam.purseRem >= rt.currentBid) {
          const squads = await this.db.listSquadEntries(rt.room.id);
          const rtmSquad = squads.filter((s) => s.teamId === rtmTeam.id);
          const overseasCount = rtmSquad.filter((s) => isOverseas(s.player?.country)).length;
          const canFitSquad = rtmSquad.length < rt.room.settings.maxSquad;
          const canFitOverseas =
            !isOverseas(rt.currentPlayer.country) || overseasCount < rt.room.settings.overseasCap;

          if (canFitSquad && canFitOverseas) {
            const expiresAt = Date.now() + 15_000;
            rt.rtmWindow = {
              active: true,
              rtmTeamId: rtmTeam.id,
              rtmFranchise: rtmTeam.franchise,
              winningTeamId: rt.highestTeamId,
              winningFranchise: rt.highestFranchise || '',
              amount: rt.currentBid,
              secondsLeft: 15,
              expiresAt,
            };
            this.io?.to(code).emit('auction:rtm_window', {
              player: rt.currentPlayer,
              rtmWindow: {
                active: true,
                rtmTeamId: rtmTeam.id,
                rtmFranchise: rtmTeam.franchise,
                winningTeamId: rt.highestTeamId,
                winningFranchise: rt.highestFranchise || '',
                amount: rt.currentBid,
                secondsLeft: 15,
              },
            });
            return;
          }
        }
      }
    }

    await this.finalizeSale(code, rt, rt.highestTeamId, rt.currentBid, false);
  }

  async confirmSold(code: string, requesterPlayerId: string) {
    const upper = code.toUpperCase();
    const rt = await this.ensureRuntime(upper);
    const teams = await this.db.listRoomTeams(rt.room.id);
    const caller = teams.find((t) => t.playerId === requesterPlayerId);
    if (!caller || (!caller.isAuctioneer && !caller.isHost)) {
      throw new Error('Only the auctioneer or host can mark SOLD');
    }
    if (!rt.currentPlayer) throw new Error('No player on the block');
    if (!rt.highestTeamId) throw new Error('Cannot mark SOLD with no bids');

    await this.handleTimerExpired(upper, rt);
  }

  async claimRtm(code: string, teamId: string, requesterPlayerId?: string) {
    const upper = code.toUpperCase();
    const rt = await this.ensureRuntime(upper);
    if (!rt.currentPlayer || !rt.rtmWindow) {
      throw new Error('No active RTM window');
    }
    if (rt.rtmWindow.rtmTeamId !== teamId) {
      throw new Error('Your team is not eligible for this RTM');
    }
    const team = await this.db.getRoomTeamById(teamId);
    if (!team || (requesterPlayerId && team.playerId !== requesterPlayerId)) {
      throw new Error('Unauthorized RTM claim');
    }
    await this.finalizeSale(upper, rt, teamId, rt.rtmWindow.amount, true);
  }

  async declineRtm(code: string, teamId: string, requesterPlayerId?: string) {
    const upper = code.toUpperCase();
    const rt = await this.ensureRuntime(upper);
    if (!rt.currentPlayer || !rt.rtmWindow) {
      throw new Error('No active RTM window');
    }
    if (rt.rtmWindow.rtmTeamId !== teamId) {
      throw new Error('Not the RTM team');
    }
    const team = await this.db.getRoomTeamById(teamId);
    if (!team || (requesterPlayerId && team.playerId !== requesterPlayerId)) {
      throw new Error('Unauthorized');
    }
    await this.finalizeSale(upper, rt, rt.rtmWindow.winningTeamId, rt.rtmWindow.amount, false);
  }

  private async finalizeSale(
    code: string,
    rt: RoomRuntime,
    teamId: string,
    soldPrice: number,
    rtmUsed: boolean
  ) {
    const player = rt.currentPlayer;
    if (!player) return;

    if (rt.tickInterval) {
      clearInterval(rt.tickInterval);
      rt.tickInterval = null;
    }
    await this.redis.del(`timer:${code}`);

    const team = await this.db.getRoomTeamById(teamId);
    if (!team) throw new Error('Winning team not found');

    const newPurse = Math.max(0, team.purseRem - soldPrice);
    await this.db.updateTeamPurse(team.id, newPurse);
    await this.db.addSquadEntry({
      roomId: rt.room.id,
      teamId: team.id,
      playerId: player.id,
      soldPrice,
      rtmUsed,
    });
    await this.db.addAuctionBid({
      roomId: rt.room.id,
      playerId: player.id,
      teamId: team.id,
      amount: soldPrice,
      status: 'sold',
    });
    await this.db.touchRoomActivity(rt.room.id);

    rt.soldPlayerIds.add(player.id);
    rt.unsoldPoolIds.delete(player.id);
    rt.currentPlayer = null;
    rt.currentBid = 0;
    rt.highestTeamId = null;
    rt.highestFranchise = null;
    rt.expiresAt = null;
    rt.rtmWindow = null;
    rt.bidsForCurrent = [];

    this.io?.to(code).emit('auction:player_sold', {
      player,
      teamId: team.id,
      franchise: team.franchise,
      soldPrice,
      rtmUsed,
      remainingPurse: newPurse,
    });
  }

  async markUnsold(code: string, requesterPlayerId: string) {
    const upper = code.toUpperCase();
    const rt = await this.ensureRuntime(upper);
    const teams = await this.db.listRoomTeams(rt.room.id);
    const caller = teams.find((t) => t.playerId === requesterPlayerId);
    if (!caller || (!caller.isAuctioneer && !caller.isHost)) {
      throw new Error('Only the auctioneer or host can mark UNSOLD');
    }
    if (!rt.currentPlayer) throw new Error('No player on the block');
    await this.markUnsoldInternal(upper, rt);
  }

  private async markUnsoldInternal(code: string, rt: RoomRuntime) {
    const player = rt.currentPlayer;
    if (!player) return;

    if (rt.tickInterval) {
      clearInterval(rt.tickInterval);
      rt.tickInterval = null;
    }
    await this.redis.del(`timer:${code}`);

    await this.db.addAuctionBid({
      roomId: rt.room.id,
      playerId: player.id,
      teamId: null,
      amount: 0,
      status: 'unsold',
    });
    await this.db.touchRoomActivity(rt.room.id);

    rt.unsoldPoolIds.add(player.id);
    rt.currentPlayer = null;
    rt.currentBid = 0;
    rt.highestTeamId = null;
    rt.highestFranchise = null;
    rt.expiresAt = null;
    rt.rtmWindow = null;
    rt.bidsForCurrent = [];

    this.io?.to(code).emit('auction:player_unsold', { player });
  }

  async endAuction(code: string) {
    const upper = code.toUpperCase();
    const rt = await this.ensureRuntime(upper);
    if (rt.tickInterval) {
      clearInterval(rt.tickInterval);
      rt.tickInterval = null;
    }
    await this.redis.del(`timer:${upper}`);
    await this.db.updateRoomStatus(rt.room.id, 'ended');
    rt.room.status = 'ended';
    rt.currentPlayer = null;

    const results = await this.getResults(upper);
    this.io?.to(upper).emit('auction:ended', { results });
    return results;
  }

  async getResults(code: string) {
    const upper = code.toUpperCase();
    const room = await this.db.getRoomByCode(upper);
    if (!room) return null;

    const teams = await this.db.listRoomTeams(room.id);
    const squads = await this.db.listSquadEntries(room.id);
    const allPlayers = await this.db.listPlayers({ roomId: room.id });

    const soldIds = new Set(squads.map((s) => s.playerId));
    const selectedSets = room.settings.selectedSets || [];
    const poolPlayers = selectedSets.length > 0
      ? allPlayers.filter((p) => selectedSets.includes(p.setNo) || p.isCustom)
      : allPlayers;

    const unsoldPlayers = poolPlayers.filter((p) => !soldIds.has(p.id));

    const leaderboard = teams
      .map((t) => {
        const teamSquad = squads.filter((s) => s.teamId === t.id);
        const totalSpent = teamSquad.reduce((acc, s) => acc + s.soldPrice, 0);
        return {
          teamId: t.id,
          franchise: t.franchise,
          displayName: t.displayName,
          playersBought: teamSquad.length,
          overseasCount: teamSquad.filter((s) => isOverseas(s.player?.country)).length,
          totalSpent,
          purseRem: t.purseRem,
          squad: teamSquad,
        };
      })
      .sort((a, b) => b.playersBought - a.playersBought || b.totalSpent - a.totalSpent);

    return {
      roomCode: room.code,
      status: room.status,
      settings: room.settings,
      leaderboard,
      unsoldPlayers,
    };
  }
}
