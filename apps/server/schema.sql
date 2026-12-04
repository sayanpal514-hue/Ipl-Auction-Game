-- PostgreSQL Schema for IPL Auction Live (Supabase compatible)

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code CHAR(6) UNIQUE NOT NULL,
  status TEXT DEFAULT 'lobby',  -- lobby | active | ended
  settings JSONB NOT NULL,       -- purse_lakhs, timer_secs, rtm_enabled, overseas_cap, max_squad, selected_sets
  last_activity_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS room_teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID REFERENCES rooms(id) ON DELETE CASCADE,
  franchise TEXT NOT NULL,       -- "Mumbai Indians", "Chennai Super Kings", etc.
  display_name TEXT NOT NULL,
  player_id UUID,                -- anonymous UUID stored in localStorage
  purse_rem BIGINT NOT NULL,     -- in lakhs
  is_host BOOLEAN DEFAULT false,
  is_auctioneer BOOLEAN DEFAULT false
);

CREATE TABLE IF NOT EXISTS players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sr_no INT,
  first_name TEXT,
  last_name TEXT,
  country TEXT,
  state_assoc TEXT,
  dob DATE,
  age INT,
  specialism TEXT,               -- BATTER | BOWLER | ALL-ROUNDER | WICKETKEEPER
  batting_style TEXT,
  bowling_style TEXT,
  test_caps INT DEFAULT 0,
  odi_caps INT DEFAULT 0,
  t20_caps INT DEFAULT 0,
  ipl_caps INT DEFAULT 0,
  ipl_2026_team TEXT,
  ipl_2026_caps INT DEFAULT 0,
  capped_status TEXT,            -- Capped | Uncapped | Associate
  reserve_price INT NOT NULL,    -- in lakhs
  set_no INT,
  set_code TEXT,
  room_id UUID REFERENCES rooms(id) ON DELETE CASCADE -- NULL for global 282 players, set for custom room players
);

CREATE TABLE IF NOT EXISTS squad_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID REFERENCES rooms(id) ON DELETE CASCADE,
  team_id UUID REFERENCES room_teams(id) ON DELETE CASCADE,
  player_id UUID REFERENCES players(id) ON DELETE CASCADE,
  sold_price BIGINT NOT NULL,
  rtm_used BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS auction_bids (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID REFERENCES rooms(id) ON DELETE CASCADE,
  player_id UUID REFERENCES players(id) ON DELETE CASCADE,
  team_id UUID REFERENCES room_teams(id) ON DELETE SET NULL,
  amount BIGINT NOT NULL,
  status TEXT,                   -- bid | winning | sold | unsold
  placed_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_players_set_no ON players(set_no);
CREATE INDEX IF NOT EXISTS idx_players_specialism ON players(specialism);
CREATE INDEX IF NOT EXISTS idx_rooms_code ON rooms(code);
CREATE INDEX IF NOT EXISTS idx_room_teams_room_id ON room_teams(room_id);
CREATE INDEX IF NOT EXISTS idx_squad_entries_room_id ON squad_entries(room_id);
CREATE INDEX IF NOT EXISTS idx_auction_bids_room_id ON auction_bids(room_id);
