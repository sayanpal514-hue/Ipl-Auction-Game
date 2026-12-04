export type Specialism = 'BATTER' | 'BOWLER' | 'ALL-ROUNDER' | 'WICKETKEEPER';
export type CappedStatus = 'Capped' | 'Uncapped' | 'Associate';
export type RoomStatus = 'lobby' | 'active' | 'ended';

export interface FranchiseInfo {
  name: string;
  short: string;
  primary: string;
  secondary: string;
  textOnPrimary: string;
}

export const FRANCHISES: FranchiseInfo[] = [
  { name: 'Mumbai Indians', short: 'MI', primary: '#004BA0', secondary: '#FFFFFF', textOnPrimary: '#FFFFFF' },
  { name: 'Chennai Super Kings', short: 'CSK', primary: '#FDB913', secondary: '#0081E9', textOnPrimary: '#0A0F2C' },
  { name: 'Royal Challengers Bengaluru', short: 'RCB', primary: '#EC1C24', secondary: '#2B2A29', textOnPrimary: '#FFFFFF' },
  { name: 'Kolkata Knight Riders', short: 'KKR', primary: '#3A225D', secondary: '#F2BC1A', textOnPrimary: '#FFFFFF' },
  { name: 'Delhi Capitals', short: 'DC', primary: '#0057E7', secondary: '#EF1C25', textOnPrimary: '#FFFFFF' },
  { name: 'Rajasthan Royals', short: 'RR', primary: '#EA1A85', secondary: '#254AA5', textOnPrimary: '#FFFFFF' },
  { name: 'Punjab Kings', short: 'PBKS', primary: '#DCBF6C', secondary: '#ED1B24', textOnPrimary: '#0A0F2C' },
  { name: 'Sunrisers Hyderabad', short: 'SRH', primary: '#F7A721', secondary: '#E8521A', textOnPrimary: '#0A0F2C' },
  { name: 'Lucknow Super Giants', short: 'LSG', primary: '#A4CFED', secondary: '#FBBC04', textOnPrimary: '#0A0F2C' },
  { name: 'Gujarat Titans', short: 'GT', primary: '#1C1C1C', secondary: '#A9A9A9', textOnPrimary: '#FFFFFF' },
];

export function getFranchiseByNameOrShort(value?: string | null): FranchiseInfo | undefined {
  if (!value) return undefined;
  const norm = value.trim().toLowerCase();
  return FRANCHISES.find(
    (f) => f.name.toLowerCase() === norm || f.short.toLowerCase() === norm
  );
}

export const COUNTRY_FLAGS: Record<string, string> = {
  India: '🇮🇳',
  Australia: '🇦🇺',
  England: '🏴󠁧󠁢󠁥󠁮󠁧󠁿',
  'New Zealand': '🇳🇿',
  'South Africa': '🇿🇦',
  'West Indies': '🌴',
  'Sri Lanka': '🇱🇰',
  Afghanistan: '🇦🇫',
  Zimbabwe: '🇿🇼',
  USA: '🇺🇸',
};

export function getCountryFlag(country?: string | null): string {
  if (!country) return '🏏';
  return COUNTRY_FLAGS[country] || '🌍';
}

export function isOverseas(country?: string | null): boolean {
  return (country || '').trim().toLowerCase() !== 'india';
}

/**
 * Formats an amount in Lakhs (e.g. 200 -> ₹2.00 Cr, 75 -> ₹75 L, 12000 -> ₹120.00 Cr)
 */
export function formatLakhs(lakhs: number): string {
  if (lakhs >= 100) {
    const cr = lakhs / 100;
    return `₹${Number.isInteger(cr) ? cr.toString() : cr.toFixed(2)} Cr`;
  }
  return `₹${lakhs} L`;
}

export interface Player {
  id: string;
  srNo?: number;
  firstName: string;
  lastName: string;
  country: string;
  stateAssociation?: string | null;
  dob?: string | null;
  age: number;
  specialism: Specialism;
  battingStyle?: string | null;
  bowlingStyle?: string | null;
  testCaps: number;
  odiCaps: number;
  t20Caps: number;
  iplCaps?: number;
  ipl2026Team?: string | null;
  ipl2026Caps: number;
  cappedStatus: CappedStatus;
  reservePrice: number; // in lakhs
  setNo: number;
  setCode: string;
  isCustom?: boolean;
}

export interface RoomSettings {
  maxTeams: number;        // 2-10
  purseLakhs: number;      // e.g. 2000 - 12000 (₹20Cr - ₹120Cr)
  timerSecs: number;       // 10-30
  rtmEnabled: boolean;
  overseasCap: number;     // 4-8 (default 8)
  maxSquad: number;        // 20-25 (default 25)
  selectedSets: number[];  // empty = all sets 1-39
  roleFilter?: Specialism[];
  countryFilter?: string[];
}

export interface RoomTeam {
  id: string;
  roomId: string;
  franchise: string;
  displayName: string;
  playerId: string; // anonymous UUID
  purseRem: number; // in lakhs
  isHost: boolean;
  isAuctioneer: boolean;
  squadCount?: number;
  overseasCount?: number;
}

export interface SquadEntry {
  id: string;
  roomId: string;
  teamId: string;
  playerId: string;
  soldPrice: number; // in lakhs
  rtmUsed: boolean;
  player?: Player;
  franchise?: string;
}

export interface AuctionBid {
  id: string;
  roomId: string;
  playerId: string;
  teamId: string | null;
  franchise?: string;
  displayName?: string;
  amount: number;
  status: 'bid' | 'winning' | 'sold' | 'unsold';
  placedAt: string;
}

export interface RtmWindowState {
  active: boolean;
  rtmTeamId: string;
  rtmFranchise: string;
  winningTeamId: string;
  winningFranchise: string;
  amount: number;
  secondsLeft: number;
}

export interface LiveAuctionState {
  currentPlayer: Player | null;
  currentBid: number;
  highestTeamId: string | null;
  highestFranchise: string | null;
  secondsLeft: number;
  expiresAt: number | null;
  rtmWindow: RtmWindowState | null;
  soldPlayerIds: string[];
  unsoldPoolIds: string[];
  bidsForCurrent: AuctionBid[];
}

export interface RoomFullState {
  id: string;
  code: string;
  status: RoomStatus;
  settings: RoomSettings;
  createdAt: string;
  teams: RoomTeam[];
  spectators: { playerId: string; displayName: string }[];
  hostDisconnectedAt: number | null;
  auction: LiveAuctionState;
}

export const BID_INCREMENTS = [
  { label: '+20L', value: 20 },
  { label: '+50L', value: 50 },
  { label: '+1Cr', value: 100 },
] as const;
