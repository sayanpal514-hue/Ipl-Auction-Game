import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Pool } from 'pg';
import type {
  AuctionBid,
  Player,
  RoomSettings,
  RoomStatus,
  RoomTeam,
  SquadEntry,
} from '@ipl/shared';

export interface PlayerFilter {
  role?: string;
  country?: string;
  capped?: string;
  set?: number;
  minPrice?: number;
  maxPrice?: number;
  search?: string;
  sort?: 'price_desc' | 'price_asc' | 'name_asc' | 'age_asc' | 'set_asc';
  roomId?: string;
}

export interface DbRoom {
  id: string;
  code: string;
  status: RoomStatus;
  settings: RoomSettings;
  lastActivityAt: string;
  createdAt: string;
}

export interface DbClient {
  init(): Promise<void>;
  listPlayers(filter?: PlayerFilter): Promise<Player[]>;
  getPlayerById(id: string): Promise<Player | null>;
  addCustomPlayer(roomId: string, input: Omit<Player, 'id'>): Promise<Player>;
  createRoom(code: string, settings: RoomSettings): Promise<DbRoom>;
  getRoomByCode(code: string): Promise<DbRoom | null>;
  updateRoomStatus(roomId: string, status: RoomStatus): Promise<void>;
  touchRoomActivity(roomId: string): Promise<void>;
  listIdleActiveRooms(idleMs: number): Promise<DbRoom[]>;
  listRoomTeams(roomId: string): Promise<RoomTeam[]>;
  getRoomTeamById(teamId: string): Promise<RoomTeam | null>;
  upsertRoomTeam(input: {
    roomId: string;
    franchise: string;
    displayName: string;
    playerId: string;
    purseRem: number;
    isHost: boolean;
    isAuctioneer: boolean;
  }): Promise<RoomTeam>;
  updateTeamPurse(teamId: string, purseRem: number): Promise<void>;
  setTeamHost(roomId: string, teamId: string): Promise<void>;
  listSquadEntries(roomId: string): Promise<SquadEntry[]>;
  addSquadEntry(input: {
    roomId: string;
    teamId: string;
    playerId: string;
    soldPrice: number;
    rtmUsed: boolean;
  }): Promise<SquadEntry>;
  listAuctionBids(roomId: string): Promise<AuctionBid[]>;
  addAuctionBid(input: {
    roomId: string;
    playerId: string;
    teamId: string | null;
    amount: number;
    status: 'bid' | 'winning' | 'sold' | 'unsold';
  }): Promise<AuctionBid>;
  close(): Promise<void>;
}

function loadSeedPlayers(): any[] {
  const candidates = [
    path.resolve(process.cwd(), 'players_seed.json'),
    path.resolve(process.cwd(), '../../players_seed.json'),
    path.resolve(__dirname, '../../../../players_seed.json'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, 'utf-8'));
    }
  }
  throw new Error('players_seed.json not found in workspace');
}

function mapPlayerRow(r: any): Player {
  return {
    id: r.id,
    srNo: r.sr_no ?? undefined,
    firstName: r.first_name,
    lastName: r.last_name,
    country: r.country,
    stateAssociation: r.state_assoc ?? null,
    dob: r.dob ? String(r.dob).slice(0, 10) : null,
    age: Number(r.age),
    specialism: r.specialism,
    battingStyle: r.batting_style ?? null,
    bowlingStyle: r.bowling_style ?? null,
    testCaps: Number(r.test_caps ?? 0),
    odiCaps: Number(r.odi_caps ?? 0),
    t20Caps: Number(r.t20_caps ?? 0),
    iplCaps: Number(r.ipl_caps ?? 0),
    ipl2026Team: r.ipl_2026_team ?? null,
    ipl2026Caps: Number(r.ipl_2026_caps ?? 0),
    cappedStatus: r.capped_status,
    reservePrice: Number(r.reserve_price),
    setNo: Number(r.set_no ?? 0),
    setCode: r.set_code ?? 'CUSTOM',
    isCustom: Boolean(r.room_id),
  };
}

function filterAndSortPlayers(players: Player[], filter?: PlayerFilter): Player[] {
  let list = players;
  if (filter?.role && filter.role !== 'All') {
    const roleNorm = filter.role.toUpperCase();
    list = list.filter((p) => p.specialism.toUpperCase() === roleNorm);
  }
  if (filter?.country && filter.country !== 'All') {
    if (filter.country === 'Others') {
      const major = new Set([
        'India', 'Australia', 'England', 'West Indies',
        'New Zealand', 'South Africa', 'Sri Lanka', 'Afghanistan',
      ]);
      list = list.filter((p) => !major.has(p.country));
    } else {
      list = list.filter((p) => p.country.toLowerCase() === filter.country!.toLowerCase());
    }
  }
  if (filter?.capped && filter.capped !== 'All') {
    list = list.filter((p) => p.cappedStatus.toLowerCase() === filter.capped!.toLowerCase());
  }
  if (filter?.set !== undefined && !Number.isNaN(filter.set)) {
    list = list.filter((p) => p.setNo === filter.set);
  }
  if (filter?.minPrice !== undefined && !Number.isNaN(filter.minPrice)) {
    list = list.filter((p) => p.reservePrice >= filter.minPrice!);
  }
  if (filter?.maxPrice !== undefined && !Number.isNaN(filter.maxPrice)) {
    list = list.filter((p) => p.reservePrice <= filter.maxPrice!);
  }
  if (filter?.search?.trim()) {
    const q = filter.search.trim().toLowerCase();
    list = list.filter((p) =>
      `${p.firstName} ${p.lastName}`.toLowerCase().includes(q)
    );
  }

  const sort = filter?.sort || 'set_asc';
  list = [...list].sort((a, b) => {
    switch (sort) {
      case 'price_desc':
        return b.reservePrice - a.reservePrice || (a.srNo ?? 999) - (b.srNo ?? 999);
      case 'price_asc':
        return a.reservePrice - b.reservePrice || (a.srNo ?? 999) - (b.srNo ?? 999);
      case 'name_asc':
        return `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`);
      case 'age_asc':
        return a.age - b.age;
      case 'set_asc':
      default:
        return a.setNo - b.setNo || (a.srNo ?? 999) - (b.srNo ?? 999);
    }
  });
  return list;
}

class PostgresDbClient implements DbClient {
  private pool: Pool;

  constructor(databaseUrl: string) {
    this.pool = new Pool({
      connectionString: databaseUrl,
      ssl: databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1')
        ? false
        : { rejectUnauthorized: false },
    });
  }

  async init(): Promise<void> {
    const schemaPath = path.resolve(__dirname, '../../schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
    await this.pool.query(schemaSql);

    const { rows } = await this.pool.query('SELECT COUNT(*)::int AS cnt FROM players WHERE room_id IS NULL');
    if (rows[0].cnt === 0) {
      const seed = loadSeedPlayers();
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        for (const p of seed) {
          await client.query(
            `INSERT INTO players (
              sr_no, first_name, last_name, country, state_assoc, dob, age,
              specialism, batting_style, bowling_style, test_caps, odi_caps, t20_caps, ipl_caps,
              ipl_2026_team, ipl_2026_caps, capped_status, reserve_price, set_no, set_code
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
            [
              p.srNo, p.firstName, p.lastName, p.country, p.stateAssociation, p.dob, p.age,
              p.specialism, p.battingStyle, p.bowlingStyle, p.testCaps, p.odiCaps, p.t20Caps, p.iplCaps,
              p.ipl2026Team, p.ipl2026Caps, p.cappedStatus, p.reservePrice, p.setNo, p.setCode,
            ]
          );
        }
        await client.query('COMMIT');
        console.log(`[DB:Postgres] Seeded ${seed.length} players`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }
  }

  async listPlayers(filter?: PlayerFilter): Promise<Player[]> {
    const { rows } = await this.pool.query(
      'SELECT * FROM players WHERE room_id IS NULL OR room_id = $1 ORDER BY set_no ASC, sr_no ASC',
      [filter?.roomId || null]
    );
    return filterAndSortPlayers(rows.map(mapPlayerRow), filter);
  }

  async getPlayerById(id: string): Promise<Player | null> {
    const { rows } = await this.pool.query('SELECT * FROM players WHERE id = $1', [id]);
    return rows[0] ? mapPlayerRow(rows[0]) : null;
  }

  async addCustomPlayer(roomId: string, input: Omit<Player, 'id'>): Promise<Player> {
    const { rows } = await this.pool.query(
      `INSERT INTO players (
        first_name, last_name, country, state_assoc, dob, age, specialism,
        batting_style, bowling_style, test_caps, odi_caps, t20_caps, ipl_caps,
        ipl_2026_team, ipl_2026_caps, capped_status, reserve_price, set_no, set_code, room_id
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
      RETURNING *`,
      [
        input.firstName, input.lastName, input.country, input.stateAssociation ?? null,
        input.dob ?? null, input.age, input.specialism, input.battingStyle ?? 'RHB',
        input.bowlingStyle ?? null, input.testCaps ?? 0, input.odiCaps ?? 0, input.t20Caps ?? 0,
        input.iplCaps ?? 0, input.ipl2026Team ?? null, input.ipl2026Caps ?? 0,
        input.cappedStatus, input.reservePrice, input.setNo ?? 40, input.setCode ?? 'CUSTOM', roomId,
      ]
    );
    return mapPlayerRow(rows[0]);
  }

  async createRoom(code: string, settings: RoomSettings): Promise<DbRoom> {
    const { rows } = await this.pool.query(
      'INSERT INTO rooms (code, status, settings) VALUES ($1, $2, $3) RETURNING *',
      [code, 'lobby', JSON.stringify(settings)]
    );
    const r = rows[0];
    return {
      id: r.id,
      code: r.code.trim(),
      status: r.status,
      settings: r.settings,
      lastActivityAt: r.last_activity_at.toISOString(),
      createdAt: r.created_at.toISOString(),
    };
  }

  async getRoomByCode(code: string): Promise<DbRoom | null> {
    const { rows } = await this.pool.query('SELECT * FROM rooms WHERE code = $1', [code.toUpperCase()]);
    if (!rows[0]) return null;
    const r = rows[0];
    return {
      id: r.id,
      code: r.code.trim(),
      status: r.status,
      settings: r.settings,
      lastActivityAt: new Date(r.last_activity_at).toISOString(),
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async updateRoomStatus(roomId: string, status: RoomStatus): Promise<void> {
    await this.pool.query('UPDATE rooms SET status = $1, last_activity_at = now() WHERE id = $2', [status, roomId]);
  }

  async touchRoomActivity(roomId: string): Promise<void> {
    await this.pool.query('UPDATE rooms SET last_activity_at = now() WHERE id = $1', [roomId]);
  }

  async listIdleActiveRooms(idleMs: number): Promise<DbRoom[]> {
    const cutoff = new Date(Date.now() - idleMs).toISOString();
    const { rows } = await this.pool.query(
      "SELECT * FROM rooms WHERE status IN ('lobby', 'active') AND last_activity_at < $1",
      [cutoff]
    );
    return rows.map((r) => ({
      id: r.id,
      code: r.code.trim(),
      status: r.status,
      settings: r.settings,
      lastActivityAt: new Date(r.last_activity_at).toISOString(),
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async listRoomTeams(roomId: string): Promise<RoomTeam[]> {
    const { rows } = await this.pool.query('SELECT * FROM room_teams WHERE room_id = $1 ORDER BY is_host DESC, franchise ASC', [roomId]);
    return rows.map((r) => ({
      id: r.id,
      roomId: r.room_id,
      franchise: r.franchise,
      displayName: r.display_name,
      playerId: r.player_id,
      purseRem: Number(r.purse_rem),
      isHost: Boolean(r.is_host),
      isAuctioneer: Boolean(r.is_auctioneer),
    }));
  }

  async getRoomTeamById(teamId: string): Promise<RoomTeam | null> {
    const { rows } = await this.pool.query('SELECT * FROM room_teams WHERE id = $1', [teamId]);
    if (!rows[0]) return null;
    const r = rows[0];
    return {
      id: r.id,
      roomId: r.room_id,
      franchise: r.franchise,
      displayName: r.display_name,
      playerId: r.player_id,
      purseRem: Number(r.purse_rem),
      isHost: Boolean(r.is_host),
      isAuctioneer: Boolean(r.is_auctioneer),
    };
  }

  async upsertRoomTeam(input: {
    roomId: string;
    franchise: string;
    displayName: string;
    playerId: string;
    purseRem: number;
    isHost: boolean;
    isAuctioneer: boolean;
  }): Promise<RoomTeam> {
    const existing = await this.pool.query(
      'SELECT * FROM room_teams WHERE room_id = $1 AND (player_id = $2 OR franchise = $3)',
      [input.roomId, input.playerId, input.franchise]
    );
    if (existing.rows.length > 0) {
      const takenByOther = existing.rows.find(
        (r) => r.franchise === input.franchise && r.player_id !== input.playerId
      );
      if (takenByOther) {
        throw new Error(`Franchise ${input.franchise} is already claimed`);
      }
      const own = existing.rows.find((r) => r.player_id === input.playerId);
      if (own) {
        const { rows } = await this.pool.query(
          'UPDATE room_teams SET franchise = $1, display_name = $2 WHERE id = $3 RETURNING *',
          [input.franchise, input.displayName, own.id]
        );
        const r = rows[0];
        return {
          id: r.id, roomId: r.room_id, franchise: r.franchise, displayName: r.display_name,
          playerId: r.player_id, purseRem: Number(r.purse_rem), isHost: r.is_host, isAuctioneer: r.is_auctioneer,
        };
      }
    }
    const { rows } = await this.pool.query(
      `INSERT INTO room_teams (room_id, franchise, display_name, player_id, purse_rem, is_host, is_auctioneer)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [input.roomId, input.franchise, input.displayName, input.playerId, input.purseRem, input.isHost, input.isAuctioneer]
    );
    const r = rows[0];
    return {
      id: r.id, roomId: r.room_id, franchise: r.franchise, displayName: r.display_name,
      playerId: r.player_id, purseRem: Number(r.purse_rem), isHost: r.is_host, isAuctioneer: r.is_auctioneer,
    };
  }

  async updateTeamPurse(teamId: string, purseRem: number): Promise<void> {
    await this.pool.query('UPDATE room_teams SET purse_rem = $1 WHERE id = $2', [purseRem, teamId]);
  }

  async setTeamHost(roomId: string, teamId: string): Promise<void> {
    await this.pool.query('UPDATE room_teams SET is_host = false, is_auctioneer = false WHERE room_id = $1', [roomId]);
    await this.pool.query('UPDATE room_teams SET is_host = true, is_auctioneer = true WHERE id = $1', [teamId]);
  }

  async listSquadEntries(roomId: string): Promise<SquadEntry[]> {
    const { rows } = await this.pool.query(
      `SELECT se.*, p.*, rt.franchise,
              se.id AS se_id, se.room_id AS se_room_id, se.team_id AS se_team_id, se.player_id AS se_player_id
       FROM squad_entries se
       JOIN players p ON p.id = se.player_id
       JOIN room_teams rt ON rt.id = se.team_id
       WHERE se.room_id = $1
       ORDER BY se.created_at ASC`,
      [roomId]
    );
    return rows.map((r) => ({
      id: r.se_id,
      roomId: r.se_room_id,
      teamId: r.se_team_id,
      playerId: r.se_player_id,
      soldPrice: Number(r.sold_price),
      rtmUsed: Boolean(r.rtm_used),
      franchise: r.franchise,
      player: mapPlayerRow({ ...r, id: r.se_player_id }),
    }));
  }

  async addSquadEntry(input: {
    roomId: string;
    teamId: string;
    playerId: string;
    soldPrice: number;
    rtmUsed: boolean;
  }): Promise<SquadEntry> {
    const { rows } = await this.pool.query(
      `INSERT INTO squad_entries (room_id, team_id, player_id, sold_price, rtm_used)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [input.roomId, input.teamId, input.playerId, input.soldPrice, input.rtmUsed]
    );
    const r = rows[0];
    return {
      id: r.id,
      roomId: r.room_id,
      teamId: r.team_id,
      playerId: r.player_id,
      soldPrice: Number(r.sold_price),
      rtmUsed: Boolean(r.rtm_used),
    };
  }

  async listAuctionBids(roomId: string): Promise<AuctionBid[]> {
    const { rows } = await this.pool.query(
      `SELECT ab.*, rt.franchise, rt.display_name
       FROM auction_bids ab
       LEFT JOIN room_teams rt ON rt.id = ab.team_id
       WHERE ab.room_id = $1
       ORDER BY ab.placed_at DESC`,
      [roomId]
    );
    return rows.map((r) => ({
      id: r.id,
      roomId: r.room_id,
      playerId: r.player_id,
      teamId: r.team_id,
      franchise: r.franchise ?? undefined,
      displayName: r.display_name ?? undefined,
      amount: Number(r.amount),
      status: r.status,
      placedAt: new Date(r.placed_at).toISOString(),
    }));
  }

  async addAuctionBid(input: {
    roomId: string;
    playerId: string;
    teamId: string | null;
    amount: number;
    status: 'bid' | 'winning' | 'sold' | 'unsold';
  }): Promise<AuctionBid> {
    const { rows } = await this.pool.query(
      `INSERT INTO auction_bids (room_id, player_id, team_id, amount, status)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [input.roomId, input.playerId, input.teamId, input.amount, input.status]
    );
    const r = rows[0];
    return {
      id: r.id,
      roomId: r.room_id,
      playerId: r.player_id,
      teamId: r.team_id,
      amount: Number(r.amount),
      status: r.status,
      placedAt: new Date(r.placed_at).toISOString(),
    };
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

class SqliteDbClient implements DbClient {
  private db: any;

  constructor(dbPath: string) {
    // Node 24 built-in node:sqlite
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { DatabaseSync } = require('node:sqlite');
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
  }

  async init(): Promise<void> {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS rooms (
        id TEXT PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        status TEXT DEFAULT 'lobby',
        settings TEXT NOT NULL,
        last_activity_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS room_teams (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
        franchise TEXT NOT NULL,
        display_name TEXT NOT NULL,
        player_id TEXT NOT NULL,
        purse_rem INTEGER NOT NULL,
        is_host INTEGER DEFAULT 0,
        is_auctioneer INTEGER DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS players (
        id TEXT PRIMARY KEY,
        sr_no INTEGER,
        first_name TEXT,
        last_name TEXT,
        country TEXT,
        state_assoc TEXT,
        dob TEXT,
        age INTEGER,
        specialism TEXT,
        batting_style TEXT,
        bowling_style TEXT,
        test_caps INTEGER DEFAULT 0,
        odi_caps INTEGER DEFAULT 0,
        t20_caps INTEGER DEFAULT 0,
        ipl_caps INTEGER DEFAULT 0,
        ipl_2026_team TEXT,
        ipl_2026_caps INTEGER DEFAULT 0,
        capped_status TEXT,
        reserve_price INTEGER NOT NULL,
        set_no INTEGER,
        set_code TEXT,
        room_id TEXT REFERENCES rooms(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS squad_entries (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
        team_id TEXT NOT NULL REFERENCES room_teams(id) ON DELETE CASCADE,
        player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        sold_price INTEGER NOT NULL,
        rtm_used INTEGER DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS auction_bids (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
        player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
        team_id TEXT REFERENCES room_teams(id) ON DELETE SET NULL,
        amount INTEGER NOT NULL,
        status TEXT,
        placed_at TEXT NOT NULL
      );
    `);

    const countRow = this.db.prepare('SELECT COUNT(*) AS cnt FROM players WHERE room_id IS NULL').get();
    if (countRow.cnt === 0) {
      const seed = loadSeedPlayers();
      const stmt = this.db.prepare(`
        INSERT INTO players (
          id, sr_no, first_name, last_name, country, state_assoc, dob, age,
          specialism, batting_style, bowling_style, test_caps, odi_caps, t20_caps, ipl_caps,
          ipl_2026_team, ipl_2026_caps, capped_status, reserve_price, set_no, set_code, room_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `);
      this.db.exec('BEGIN');
      try {
        for (const p of seed) {
          stmt.run(
            crypto.randomUUID(), p.srNo, p.firstName, p.lastName, p.country, p.stateAssociation, p.dob, p.age,
            p.specialism, p.battingStyle, p.bowlingStyle, p.testCaps, p.odiCaps, p.t20Caps, p.iplCaps,
            p.ipl2026Team, p.ipl2026Caps, p.cappedStatus, p.reservePrice, p.setNo, p.setCode
          );
        }
        this.db.exec('COMMIT');
        console.log(`[DB:SQLite] Seeded ${seed.length} players`);
      } catch (err) {
        this.db.exec('ROLLBACK');
        throw err;
      }
    }
  }

  async listPlayers(filter?: PlayerFilter): Promise<Player[]> {
    const rows = filter?.roomId
      ? this.db.prepare('SELECT * FROM players WHERE room_id IS NULL OR room_id = ?').all(filter.roomId)
      : this.db.prepare('SELECT * FROM players WHERE room_id IS NULL').all();
    return filterAndSortPlayers(rows.map(mapPlayerRow), filter);
  }

  async getPlayerById(id: string): Promise<Player | null> {
    const row = this.db.prepare('SELECT * FROM players WHERE id = ?').get(id);
    return row ? mapPlayerRow(row) : null;
  }

  async addCustomPlayer(roomId: string, input: Omit<Player, 'id'>): Promise<Player> {
    const id = crypto.randomUUID();
    this.db.prepare(`
      INSERT INTO players (
        id, first_name, last_name, country, state_assoc, dob, age, specialism,
        batting_style, bowling_style, test_caps, odi_caps, t20_caps, ipl_caps,
        ipl_2026_team, ipl_2026_caps, capped_status, reserve_price, set_no, set_code, room_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, input.firstName, input.lastName, input.country, input.stateAssociation ?? null,
      input.dob ?? null, input.age, input.specialism, input.battingStyle ?? 'RHB',
      input.bowlingStyle ?? null, input.testCaps ?? 0, input.odiCaps ?? 0, input.t20Caps ?? 0,
      input.iplCaps ?? 0, input.ipl2026Team ?? null, input.ipl2026Caps ?? 0,
      input.cappedStatus, input.reservePrice, input.setNo ?? 40, input.setCode ?? 'CUSTOM', roomId
    );
    return (await this.getPlayerById(id))!;
  }

  async createRoom(code: string, settings: RoomSettings): Promise<DbRoom> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(
      'INSERT INTO rooms (id, code, status, settings, last_activity_at, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, code, 'lobby', JSON.stringify(settings), now, now);
    return { id, code, status: 'lobby', settings, lastActivityAt: now, createdAt: now };
  }

  async getRoomByCode(code: string): Promise<DbRoom | null> {
    const r = this.db.prepare('SELECT * FROM rooms WHERE code = ?').get(code.toUpperCase());
    if (!r) return null;
    return {
      id: r.id,
      code: r.code,
      status: r.status,
      settings: JSON.parse(r.settings),
      lastActivityAt: r.last_activity_at,
      createdAt: r.created_at,
    };
  }

  async updateRoomStatus(roomId: string, status: RoomStatus): Promise<void> {
    const now = new Date().toISOString();
    this.db.prepare('UPDATE rooms SET status = ?, last_activity_at = ? WHERE id = ?').run(status, now, roomId);
  }

  async touchRoomActivity(roomId: string): Promise<void> {
    const now = new Date().toISOString();
    this.db.prepare('UPDATE rooms SET last_activity_at = ? WHERE id = ?').run(now, roomId);
  }

  async listIdleActiveRooms(idleMs: number): Promise<DbRoom[]> {
    const cutoff = new Date(Date.now() - idleMs).toISOString();
    const rows = this.db.prepare(
      "SELECT * FROM rooms WHERE status IN ('lobby', 'active') AND last_activity_at < ?"
    ).all(cutoff);
    return rows.map((r: any) => ({
      id: r.id,
      code: r.code,
      status: r.status,
      settings: JSON.parse(r.settings),
      lastActivityAt: r.last_activity_at,
      createdAt: r.created_at,
    }));
  }

  async listRoomTeams(roomId: string): Promise<RoomTeam[]> {
    const rows = this.db.prepare('SELECT * FROM room_teams WHERE room_id = ? ORDER BY is_host DESC, franchise ASC').all(roomId);
    return rows.map((r: any) => ({
      id: r.id,
      roomId: r.room_id,
      franchise: r.franchise,
      displayName: r.display_name,
      playerId: r.player_id,
      purseRem: Number(r.purse_rem),
      isHost: Boolean(r.is_host),
      isAuctioneer: Boolean(r.is_auctioneer),
    }));
  }

  async getRoomTeamById(teamId: string): Promise<RoomTeam | null> {
    const r = this.db.prepare('SELECT * FROM room_teams WHERE id = ?').get(teamId);
    if (!r) return null;
    return {
      id: r.id,
      roomId: r.room_id,
      franchise: r.franchise,
      displayName: r.display_name,
      playerId: r.player_id,
      purseRem: Number(r.purse_rem),
      isHost: Boolean(r.is_host),
      isAuctioneer: Boolean(r.is_auctioneer),
    };
  }

  async upsertRoomTeam(input: {
    roomId: string;
    franchise: string;
    displayName: string;
    playerId: string;
    purseRem: number;
    isHost: boolean;
    isAuctioneer: boolean;
  }): Promise<RoomTeam> {
    const taken = this.db.prepare(
      'SELECT * FROM room_teams WHERE room_id = ? AND franchise = ? AND player_id != ?'
    ).get(input.roomId, input.franchise, input.playerId);
    if (taken) {
      throw new Error(`Franchise ${input.franchise} is already claimed`);
    }
    const own = this.db.prepare(
      'SELECT * FROM room_teams WHERE room_id = ? AND player_id = ?'
    ).get(input.roomId, input.playerId);

    if (own) {
      this.db.prepare('UPDATE room_teams SET franchise = ?, display_name = ? WHERE id = ?').run(
        input.franchise, input.displayName, own.id
      );
      return (await this.getRoomTeamById(own.id))!;
    }

    const id = crypto.randomUUID();
    this.db.prepare(`
      INSERT INTO room_teams (id, room_id, franchise, display_name, player_id, purse_rem, is_host, is_auctioneer)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, input.roomId, input.franchise, input.displayName, input.playerId,
      input.purseRem, input.isHost ? 1 : 0, input.isAuctioneer ? 1 : 0
    );
    return (await this.getRoomTeamById(id))!;
  }

  async updateTeamPurse(teamId: string, purseRem: number): Promise<void> {
    this.db.prepare('UPDATE room_teams SET purse_rem = ? WHERE id = ?').run(purseRem, teamId);
  }

  async setTeamHost(roomId: string, teamId: string): Promise<void> {
    this.db.prepare('UPDATE room_teams SET is_host = 0, is_auctioneer = 0 WHERE room_id = ?').run(roomId);
    this.db.prepare('UPDATE room_teams SET is_host = 1, is_auctioneer = 1 WHERE id = ?').run(teamId);
  }

  async listSquadEntries(roomId: string): Promise<SquadEntry[]> {
    const rows = this.db.prepare(`
      SELECT se.id AS se_id, se.room_id AS se_room_id, se.team_id AS se_team_id,
             se.player_id AS se_player_id, se.sold_price, se.rtm_used,
             rt.franchise, p.*
      FROM squad_entries se
      JOIN players p ON p.id = se.player_id
      JOIN room_teams rt ON rt.id = se.team_id
      WHERE se.room_id = ?
      ORDER BY se.created_at ASC
    `).all(roomId);
    return rows.map((r: any) => ({
      id: r.se_id,
      roomId: r.se_room_id,
      teamId: r.se_team_id,
      playerId: r.se_player_id,
      soldPrice: Number(r.sold_price),
      rtmUsed: Boolean(r.rtm_used),
      franchise: r.franchise,
      player: mapPlayerRow({ ...r, id: r.se_player_id }),
    }));
  }

  async addSquadEntry(input: {
    roomId: string;
    teamId: string;
    playerId: string;
    soldPrice: number;
    rtmUsed: boolean;
  }): Promise<SquadEntry> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO squad_entries (id, room_id, team_id, player_id, sold_price, rtm_used, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, input.roomId, input.teamId, input.playerId, input.soldPrice, input.rtmUsed ? 1 : 0, now);
    return {
      id,
      roomId: input.roomId,
      teamId: input.teamId,
      playerId: input.playerId,
      soldPrice: input.soldPrice,
      rtmUsed: input.rtmUsed,
    };
  }

  async listAuctionBids(roomId: string): Promise<AuctionBid[]> {
    const rows = this.db.prepare(`
      SELECT ab.*, rt.franchise, rt.display_name
      FROM auction_bids ab
      LEFT JOIN room_teams rt ON rt.id = ab.team_id
      WHERE ab.room_id = ?
      ORDER BY ab.placed_at DESC
    `).all(roomId);
    return rows.map((r: any) => ({
      id: r.id,
      roomId: r.room_id,
      playerId: r.player_id,
      teamId: r.team_id,
      franchise: r.franchise ?? undefined,
      displayName: r.display_name ?? undefined,
      amount: Number(r.amount),
      status: r.status,
      placedAt: r.placed_at,
    }));
  }

  async addAuctionBid(input: {
    roomId: string;
    playerId: string;
    teamId: string | null;
    amount: number;
    status: 'bid' | 'winning' | 'sold' | 'unsold';
  }): Promise<AuctionBid> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO auction_bids (id, room_id, player_id, team_id, amount, status, placed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, input.roomId, input.playerId, input.teamId, input.amount, input.status, now);
    return {
      id,
      roomId: input.roomId,
      playerId: input.playerId,
      teamId: input.teamId,
      amount: input.amount,
      status: input.status,
      placedAt: now,
    };
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

export function createDbClient(): DbClient {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    console.log('[DB] Connecting to PostgreSQL via DATABASE_URL');
    return new PostgresDbClient(databaseUrl);
  }
  const sqlitePath = path.resolve(process.cwd(), 'data/ipl_auction.db');
  console.log(`[DB] DATABASE_URL not set; using local SQLite at ${sqlitePath}`);
  return new SqliteDbClient(sqlitePath);
}
