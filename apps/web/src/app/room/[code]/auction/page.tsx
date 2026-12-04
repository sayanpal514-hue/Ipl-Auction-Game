'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  BID_INCREMENTS,
  formatLakhs,
  getFranchiseByNameOrShort,
  isOverseas,
  type Player,
  type RoomFullState,
  type RoomTeam,
  type SquadEntry,
} from '@ipl/shared';
import { apiFetch, getOrCreatePlayerId, getSocket } from '@/lib/api';
import { PlayerCard } from '@/components/PlayerCard';
import { CountdownRing } from '@/components/CountdownRing';
import { SquadModal } from '@/components/SquadModal';
import {
  Gavel,
  Shuffle,
  Search,
  Users,
  Plus,
  Flag,
  ShieldAlert,
  ChevronUp,
  ChevronDown,
  X,
} from 'lucide-react';

const COUNTRIES = [
  'All',
  'India',
  'Australia',
  'England',
  'West Indies',
  'New Zealand',
  'South Africa',
  'Sri Lanka',
  'Afghanistan',
  'Others',
];

export default function AuctionRoomPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = String(params.code || '').toUpperCase();

  const [playerId, setPlayerId] = useState('');
  const [state, setState] = useState<RoomFullState | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [squads, setSquads] = useState<SquadEntry[]>([]);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [isRtmTick, setIsRtmTick] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [customBid, setCustomBid] = useState('');

  // Nomination filters
  const [poolTab, setPoolTab] = useState<'available' | 'unsold'>('available');
  const [roleFilter, setRoleFilter] = useState('All');
  const [countryFilter, setCountryFilter] = useState('All');
  const [cappedFilter, setCappedFilter] = useState('All');
  const [setFilter, setSetFilter] = useState('All');
  const [maxPriceFilter, setMaxPriceFilter] = useState(200);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('set_asc');

  // Modals / Mobile sheet
  const [selectedTeamModal, setSelectedTeamModal] = useState<RoomTeam | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [customPlayerModalOpen, setCustomPlayerModalOpen] = useState(false);
  const [cpForm, setCpForm] = useState({
    firstName: '',
    lastName: '',
    country: 'India',
    age: 23,
    specialism: 'BATTER',
    battingStyle: 'RHB',
    bowlingStyle: '',
    cappedStatus: 'Uncapped',
    reservePrice: 30,
  });

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const syncFullState = useCallback(async () => {
    try {
      const [roomRes, squadsRes, playersRes] = await Promise.all([
        apiFetch<RoomFullState>(`/api/rooms/${code}`),
        apiFetch<{ teams: (RoomTeam & { players: SquadEntry[] })[] }>(`/api/rooms/${code}/squads`),
        apiFetch<{ players: Player[] }>(`/api/players?room_code=${code}`),
      ]);
      setState(roomRes);
      setSecondsLeft(roomRes.auction.secondsLeft);
      setIsRtmTick(Boolean(roomRes.auction.rtmWindow?.active));
      setSquads(squadsRes.teams.flatMap((t) => t.players));
      setPlayers(playersRes.players);
      if (roomRes.status === 'ended') {
        router.replace(`/room/${code}/results`);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to sync room');
    }
  }, [code, router]);

  useEffect(() => {
    const pid = getOrCreatePlayerId();
    setPlayerId(pid);
    syncFullState();

    const socket = getSocket();
    const joinRoom = () => {
      socket.emit('room:join', { roomCode: code, playerId: pid });
    };
    joinRoom();

    socket.on('connect', () => {
      joinRoom();
      syncFullState();
    });
    socket.on('room:state', (full: RoomFullState) => {
      setState(full);
      setSecondsLeft(full.auction.secondsLeft);
    });
    socket.on('auction:player_nominated', (player: Player) => {
      setState((prev) =>
        prev
          ? {
              ...prev,
              auction: {
                ...prev.auction,
                currentPlayer: player,
                currentBid: 0,
                highestTeamId: null,
                highestFranchise: null,
                rtmWindow: null,
                bidsForCurrent: [],
              },
            }
          : prev
      );
      setIsRtmTick(false);
    });
    socket.on('auction:bid_placed', (payload) => {
      setState((prev) =>
        prev
          ? {
              ...prev,
              auction: {
                ...prev.auction,
                currentBid: payload.amount,
                highestTeamId: payload.teamId,
                highestFranchise: payload.franchise,
                bidsForCurrent: payload.bid
                  ? [payload.bid, ...prev.auction.bidsForCurrent]
                  : prev.auction.bidsForCurrent,
              },
            }
          : prev
      );
    });
    socket.on('auction:timer', ({ secondsLeft: s, isRtm }) => {
      setSecondsLeft(s);
      setIsRtmTick(Boolean(isRtm));
    });
    socket.on('auction:rtm_window', ({ rtmWindow }) => {
      setState((prev) =>
        prev ? { ...prev, auction: { ...prev.auction, rtmWindow } } : prev
      );
      setIsRtmTick(true);
      setSecondsLeft(15);
    });
    socket.on('auction:player_sold', ({ player, franchise, soldPrice, rtmUsed }) => {
      showToast(
        `SOLD! ${player.firstName} ${player.lastName} → ${franchise} for ${formatLakhs(soldPrice)}${
          rtmUsed ? ' (RTM)' : ''
        }`
      );
      syncFullState();
    });
    socket.on('auction:player_unsold', ({ player }) => {
      showToast(`UNSOLD: ${player.firstName} ${player.lastName} returned to pool`);
      syncFullState();
    });
    socket.on('auction:ended', () => {
      router.push(`/room/${code}/results`);
    });
    socket.on('room:player_update', () => syncFullState());
    socket.on('room:host_disconnected', () => syncFullState());
    socket.on('auction:error', ({ message }) => {
      setError(message);
      setTimeout(() => setError(''), 3500);
    });

    return () => {
      socket.off('connect');
      socket.off('room:state');
      socket.off('auction:player_nominated');
      socket.off('auction:bid_placed');
      socket.off('auction:timer');
      socket.off('auction:rtm_window');
      socket.off('auction:player_sold');
      socket.off('auction:player_unsold');
      socket.off('auction:ended');
      socket.off('room:player_update');
      socket.off('room:host_disconnected');
      socket.off('auction:error');
    };
  }, [code, router, syncFullState]);

  const myTeam = state?.teams.find((t) => t.playerId === playerId) || null;
  const isAuctioneer = Boolean(myTeam?.isAuctioneer || myTeam?.isHost);
  const currentPlayer = state?.auction.currentPlayer || null;
  const currentBid = state?.auction.currentBid || 0;
  const highestTeamId = state?.auction.highestTeamId || null;
  const rtmWindow = state?.auction.rtmWindow || null;

  // Filtered nomination list
  const filteredPool = useMemo(() => {
    if (!state) return [];
    const soldSet = new Set(state.auction.soldPlayerIds);
    const unsoldSet = new Set(state.auction.unsoldPoolIds);
    const selectedSets = state.settings.selectedSets || [];

    let list = players.filter((p) => {
      if (soldSet.has(p.id)) return false;
      if (selectedSets.length > 0 && !selectedSets.includes(p.setNo) && !p.isCustom) return false;
      if (poolTab === 'unsold') return unsoldSet.has(p.id);
      return !unsoldSet.has(p.id);
    });

    if (roleFilter !== 'All') list = list.filter((p) => p.specialism === roleFilter);
    if (countryFilter !== 'All') {
      if (countryFilter === 'Others') {
        const major = new Set([
          'India', 'Australia', 'England', 'West Indies',
          'New Zealand', 'South Africa', 'Sri Lanka', 'Afghanistan',
        ]);
        list = list.filter((p) => !major.has(p.country));
      } else {
        list = list.filter((p) => p.country === countryFilter);
      }
    }
    if (cappedFilter !== 'All') list = list.filter((p) => p.cappedStatus === cappedFilter);
    if (setFilter !== 'All') list = list.filter((p) => p.setNo === Number(setFilter));
    list = list.filter((p) => p.reservePrice <= maxPriceFilter);
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter((p) => `${p.firstName} ${p.lastName}`.toLowerCase().includes(q));
    }

    return [...list].sort((a, b) => {
      if (sortBy === 'price_desc') return b.reservePrice - a.reservePrice;
      if (sortBy === 'name_asc') return `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`);
      if (sortBy === 'age_asc') return a.age - b.age;
      return a.setNo - b.setNo;
    });
  }, [players, state, poolTab, roleFilter, countryFilter, cappedFilter, setFilter, maxPriceFilter, searchQuery, sortBy]);

  // Bid eligibility for myTeam
  const mySquadCount = myTeam?.squadCount || 0;
  const myOverseasCount = myTeam?.overseasCount || 0;
  const isLocked = useMemo(() => {
    if (!myTeam || !currentPlayer || !state) return true;
    if (rtmWindow?.active) return true;
    if (highestTeamId === myTeam.id) return true;
    if (myTeam.purseRem < currentPlayer.reservePrice) return true;
    if (mySquadCount >= state.settings.maxSquad) return true;
    if (isOverseas(currentPlayer.country) && myOverseasCount >= state.settings.overseasCap) return true;
    return false;
  }, [myTeam, currentPlayer, state, rtmWindow, highestTeamId, mySquadCount, myOverseasCount]);

  const emitBid = (amount: number) => {
    if (!myTeam) return;
    getSocket().emit('auction:bid', {
      roomCode: code,
      teamId: myTeam.id,
      amount,
      requesterId: playerId,
    });
  };

  const emitNominate = (pid: string) => {
    getSocket().emit('auction:nominate', {
      roomCode: code,
      playerId: pid,
      requesterId: playerId,
    });
  };

  const handleRandomPick = () => {
    if (filteredPool.length === 0) return;
    const pick = filteredPool[Math.floor(Math.random() * filteredPool.length)];
    emitNominate(pick.id);
  };

  const handleAddCustomPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/rooms/${code}/players`, {
        method: 'POST',
        body: JSON.stringify({ playerId, player: cpForm }),
      });
      setCustomPlayerModalOpen(false);
      setCpForm({
        firstName: '',
        lastName: '',
        country: 'India',
        age: 23,
        specialism: 'BATTER',
        battingStyle: 'RHB',
        bowlingStyle: '',
        cappedStatus: 'Uncapped',
        reservePrice: 30,
      });
      syncFullState();
      showToast('Custom player added to pool');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleClaimHost = async () => {
    try {
      await apiFetch(`/api/rooms/${code}/claim-host`, {
        method: 'POST',
        body: JSON.stringify({ playerId }),
      });
      syncFullState();
      showToast('You are now Host & Auctioneer');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleEndAuction = async () => {
    try {
      await apiFetch(`/api/rooms/${code}/end`, {
        method: 'PATCH',
        body: JSON.stringify({ playerId }),
      });
    } catch (err: any) {
      setError(err.message);
    }
  };

  if (!state) {
    return (
      <main className="min-h-screen bg-[#0A0F2C] text-white flex items-center justify-center">
        <span className="font-display text-2xl uppercase text-[#FFD700]">
          Connecting to Room {code}...
        </span>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#0A0F2C] text-white pb-24 lg:pb-8">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#06091B]/95 backdrop-blur border-b border-white/15 px-3 sm:px-6 h-14 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Gavel className="w-5 h-5 text-[#FFD700]" />
          <span className="font-display font-extrabold text-xl uppercase tracking-wider">
            Room <span className="text-[#FFD700]">{code}</span>
          </span>
          <span className="hidden sm:inline text-xs text-slate-400">
            Sold: {state.auction.soldPlayerIds.length} · Unsold Pool: {state.auction.unsoldPoolIds.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {isAuctioneer && (
            <button
              onClick={handleEndAuction}
              className="min-h-[36px] px-3 bg-red-600/20 border border-red-500/50 text-red-300 text-xs font-bold uppercase hover:bg-red-600 hover:text-white"
            >
              End Auction
            </button>
          )}
        </div>
      </header>

      {/* Banners */}
      {state.hostDisconnectedAt && !myTeam?.isHost && myTeam && (
        <div className="bg-amber-500/20 border-b border-amber-500/40 px-4 py-2 flex items-center justify-between text-xs sm:text-sm">
          <span>Host disconnected. You can claim host after 30s timeout.</span>
          <button
            onClick={handleClaimHost}
            className="px-3 py-1 bg-[#FFD700] text-[#0A0F2C] font-bold uppercase text-xs"
          >
            Claim Host
          </button>
        </div>
      )}

      {toast && (
        <div className="bg-emerald-500/20 border-b border-emerald-500/50 px-4 py-2.5 text-center text-sm font-semibold text-emerald-200">
          {toast}
        </div>
      )}
      {error && (
        <div className="bg-red-500/20 border-b border-red-500/50 px-4 py-2.5 text-center text-sm font-semibold text-red-200">
          {error}
        </div>
      )}

      {/* Main Grid */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-4 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left/Center Stage (8 cols) */}
        <div className="lg:col-span-8 space-y-4">
          {/* Current Player + Timer */}
          {currentPlayer ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4 bg-[#06091B] border border-white/15 p-3 sm:p-4">
                <div>
                  <div className="text-[11px] uppercase tracking-widest text-slate-400">
                    {rtmWindow?.active ? 'Right To Match Window' : 'Live On The Block'}
                  </div>
                  <div className="font-display font-bold text-xl sm:text-2xl text-[#FFD700]">
                    {currentBid > 0
                      ? `${formatLakhs(currentBid)} — ${state.auction.highestFranchise}`
                      : `Opening at ${formatLakhs(currentPlayer.reservePrice)}`}
                  </div>
                </div>
                <CountdownRing
                  secondsLeft={secondsLeft}
                  totalSeconds={state.settings.timerSecs}
                  isRtm={isRtmTick}
                />
              </div>

              <PlayerCard
                player={currentPlayer}
                currentBid={currentBid}
                highestFranchise={state.auction.highestFranchise}
              />

              {/* RTM Banner */}
              {rtmWindow?.active && (
                <div className="p-4 bg-sky-500/15 border border-sky-400/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="font-display font-bold text-xl uppercase text-sky-300">
                      RTM Opportunity: {rtmWindow.rtmFranchise}
                    </div>
                    <p className="text-xs text-slate-300">
                      Match {rtmWindow.winningFranchise}&apos;s winning bid of{' '}
                      <strong>{formatLakhs(rtmWindow.amount)}</strong> within {secondsLeft}s?
                    </p>
                  </div>
                  {myTeam?.id === rtmWindow.rtmTeamId && (
                    <div className="flex gap-2">
                      <button
                        onClick={() =>
                          getSocket().emit('auction:rtm', {
                            roomCode: code,
                            teamId: myTeam.id,
                            requesterId: playerId,
                          })
                        }
                        className="min-h-[48px] px-5 bg-[#FFD700] text-[#0A0F2C] font-display font-extrabold uppercase"
                      >
                        Use RTM ({formatLakhs(rtmWindow.amount)})
                      </button>
                      <button
                        onClick={() =>
                          getSocket().emit('auction:rtm_decline', {
                            roomCode: code,
                            teamId: myTeam.id,
                            requesterId: playerId,
                          })
                        }
                        className="min-h-[48px] px-4 border border-white/25 text-sm font-semibold"
                      >
                        Pass
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Auctioneer Controls */}
              {isAuctioneer && !rtmWindow?.active && (
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() =>
                      getSocket().emit('auction:sold', { roomCode: code, requesterId: playerId })
                    }
                    disabled={!highestTeamId}
                    className="min-h-[56px] bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 text-white font-display font-extrabold text-2xl uppercase tracking-wider"
                  >
                    SOLD
                  </button>
                  <button
                    onClick={() =>
                      getSocket().emit('auction:unsold', { roomCode: code, requesterId: playerId })
                    }
                    className="min-h-[56px] bg-red-600 hover:bg-red-500 text-white font-display font-extrabold text-2xl uppercase tracking-wider"
                  >
                    UNSOLD
                  </button>
                </div>
              )}

              {/* Bidder Controls (Mobile-first 56px thumb targets) */}
              {myTeam && !rtmWindow?.active && (
                <div className="bg-[#121942] border border-white/15 p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs sm:text-sm">
                    <span className="text-slate-300">
                      Your Purse:{' '}
                      <strong className="text-[#FFD700] font-display text-lg">
                        {formatLakhs(myTeam.purseRem)}
                      </strong>
                    </span>
                    <span className="text-slate-400">
                      Squad {mySquadCount}/{state.settings.maxSquad} · OS {myOverseasCount}/
                      {state.settings.overseasCap}
                    </span>
                  </div>

                  {/* Purse Progress Bar */}
                  <div className="w-full h-2 bg-[#0A0F2C]">
                    <div
                      className="h-full bg-[#FFD700]"
                      style={{
                        width: `${Math.min(100, (myTeam.purseRem / state.settings.purseLakhs) * 100)}%`,
                      }}
                    />
                  </div>

                  {isLocked ? (
                    <div className="min-h-[56px] bg-[#0A0F2C] border border-white/10 flex items-center justify-center gap-2 text-sm text-slate-400">
                      <ShieldAlert className="w-4 h-4 text-amber-400" />
                      {highestTeamId === myTeam.id
                        ? 'You hold the highest bid!'
                        : myTeam.purseRem < currentPlayer.reservePrice
                        ? 'Locked: Purse below reserve price'
                        : 'Locked: Squad/Overseas limit reached'}
                    </div>
                  ) : currentBid === 0 ? (
                    <button
                      onClick={() => emitBid(currentPlayer.reservePrice)}
                      className="w-full min-h-[56px] bg-[#FFD700] hover:bg-[#FFE44D] text-[#0A0F2C] font-display font-extrabold text-2xl uppercase tracking-wider"
                    >
                      Bid Base Price ({formatLakhs(currentPlayer.reservePrice)})
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-2">
                        {BID_INCREMENTS.map((inc) => {
                          const nextAmt = currentBid + inc.value;
                          const canAfford = myTeam.purseRem >= nextAmt;
                          return (
                            <button
                              key={inc.label}
                              disabled={!canAfford}
                              onClick={() => emitBid(nextAmt)}
                              className="min-h-[56px] bg-[#FFD700] hover:bg-[#FFE44D] disabled:opacity-30 text-[#0A0F2C] font-display font-extrabold text-xl uppercase flex flex-col items-center justify-center leading-tight"
                            >
                              <span>{inc.label}</span>
                              <span className="text-[11px] font-sans font-bold">
                                {formatLakhs(nextAmt)}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="number"
                          value={customBid}
                          onChange={(e) => setCustomBid(e.target.value)}
                          placeholder={`Custom (≥ ${currentBid + 20}L)`}
                          className="flex-1 min-h-[48px] px-3 bg-[#0A0F2C] border border-white/20 text-white text-sm focus:outline-none focus:border-[#FFD700]"
                        />
                        <button
                          onClick={() => {
                            const val = Number(customBid);
                            if (val > 0) {
                              emitBid(val);
                              setCustomBid('');
                            }
                          }}
                          className="min-h-[48px] px-5 bg-white/10 hover:bg-white/20 border border-white/20 font-display font-bold uppercase"
                        >
                          Place Bid
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Bid History Feed */}
              <div className="bg-[#121942] border border-white/15 p-4">
                <h3 className="font-display font-bold text-sm uppercase tracking-widest text-slate-400 mb-2">
                  Live Bid Feed
                </h3>
                <div className="max-h-36 overflow-y-auto space-y-1.5 text-xs">
                  {state.auction.bidsForCurrent.length === 0 ? (
                    <p className="text-slate-500">Waiting for opening bid...</p>
                  ) : (
                    state.auction.bidsForCurrent.map((b) => (
                      <div
                        key={b.id}
                        className="flex items-center justify-between py-1 border-b border-white/5"
                      >
                        <span>
                          <strong className="text-[#FFD700]">{b.franchise}</strong> ({b.displayName})
                        </span>
                        <span className="font-bold">{formatLakhs(b.amount)}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* Waiting / Nomination Panel */
            <div className="bg-[#121942] border border-white/15 p-4 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display font-extrabold text-2xl sm:text-3xl uppercase">
                    {isAuctioneer ? 'Nominate Next Player' : 'Waiting for Auctioneer'}
                  </h2>
                  <p className="text-xs text-slate-400">
                    {isAuctioneer
                      ? `${filteredPool.length} players matching filters`
                      : 'The auctioneer is selecting the next player...'}
                  </p>
                </div>

                {isAuctioneer && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={handleRandomPick}
                      disabled={filteredPool.length === 0}
                      className="min-h-[44px] px-4 bg-[#FFD700] text-[#0A0F2C] font-display font-extrabold uppercase flex items-center gap-2 disabled:opacity-40"
                    >
                      <Shuffle className="w-4 h-4" /> Random Pick
                    </button>
                    <button
                      onClick={() => setCustomPlayerModalOpen(true)}
                      className="min-h-[44px] px-3 border border-white/20 hover:border-[#FFD700] text-xs font-bold uppercase flex items-center gap-1"
                    >
                      <Plus className="w-4 h-4" /> Custom
                    </button>
                  </div>
                )}
              </div>

              {isAuctioneer && (
                <>
                  {/* Pool Tabs */}
                  <div className="flex border-b border-white/15 text-xs font-bold uppercase">
                    <button
                      onClick={() => setPoolTab('available')}
                      className={`px-4 py-2.5 border-b-2 ${
                        poolTab === 'available'
                          ? 'border-[#FFD700] text-[#FFD700]'
                          : 'border-transparent text-slate-400'
                      }`}
                    >
                      Available Pool
                    </button>
                    <button
                      onClick={() => setPoolTab('unsold')}
                      className={`px-4 py-2.5 border-b-2 ${
                        poolTab === 'unsold'
                          ? 'border-[#FFD700] text-[#FFD700]'
                          : 'border-transparent text-slate-400'
                      }`}
                    >
                      Returned Unsold ({state.auction.unsoldPoolIds.length})
                    </button>
                  </div>

                  {/* Filters */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="col-span-2 relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search player name..."
                        className="w-full h-10 pl-9 pr-3 bg-[#0A0F2C] border border-white/15 text-white focus:outline-none focus:border-[#FFD700]"
                      />
                    </div>

                    <select
                      value={roleFilter}
                      onChange={(e) => setRoleFilter(e.target.value)}
                      className="h-10 px-2 bg-[#0A0F2C] border border-white/15 text-white"
                    >
                      <option value="All">All Roles</option>
                      <option value="BATTER">Batter</option>
                      <option value="BOWLER">Bowler</option>
                      <option value="ALL-ROUNDER">All-Rounder</option>
                      <option value="WICKETKEEPER">Wicketkeeper</option>
                    </select>

                    <select
                      value={countryFilter}
                      onChange={(e) => setCountryFilter(e.target.value)}
                      className="h-10 px-2 bg-[#0A0F2C] border border-white/15 text-white"
                    >
                      {COUNTRIES.map((c) => (
                        <option key={c} value={c}>
                          {c === 'All' ? 'All Countries' : c}
                        </option>
                      ))}
                    </select>

                    <select
                      value={cappedFilter}
                      onChange={(e) => setCappedFilter(e.target.value)}
                      className="h-10 px-2 bg-[#0A0F2C] border border-white/15 text-white"
                    >
                      <option value="All">All Status</option>
                      <option value="Capped">Capped</option>
                      <option value="Uncapped">Uncapped</option>
                      <option value="Associate">Associate</option>
                    </select>

                    <select
                      value={setFilter}
                      onChange={(e) => setSetFilter(e.target.value)}
                      className="h-10 px-2 bg-[#0A0F2C] border border-white/15 text-white"
                    >
                      <option value="All">All Sets (1–39)</option>
                      {Array.from({ length: 39 }, (_, i) => i + 1).map((s) => (
                        <option key={s} value={s}>
                          Set {s}
                        </option>
                      ))}
                    </select>

                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value)}
                      className="h-10 px-2 bg-[#0A0F2C] border border-white/15 text-white"
                    >
                      <option value="set_asc">Sort: Set Order</option>
                      <option value="price_desc">Price: High → Low</option>
                      <option value="name_asc">Name: A → Z</option>
                      <option value="age_asc">Age: Youngest</option>
                    </select>

                    <div className="flex flex-col justify-center px-2 bg-[#0A0F2C] border border-white/15">
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>Max Base</span>
                        <span className="text-[#FFD700] font-bold">₹{maxPriceFilter}L</span>
                      </div>
                      <input
                        type="range"
                        min={30}
                        max={200}
                        step={5}
                        value={maxPriceFilter}
                        onChange={(e) => setMaxPriceFilter(Number(e.target.value))}
                        className="accent-[#FFD700]"
                      />
                    </div>
                  </div>

                  {/* Player List */}
                  <div className="max-h-[420px] overflow-y-auto divide-y divide-white/10 border border-white/10 bg-[#0A0F2C]">
                    {filteredPool.slice(0, 80).map((p) => (
                      <div
                        key={p.id}
                        className="p-3 flex items-center justify-between gap-3 hover:bg-[#121942]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-sm truncate">
                            {p.firstName} {p.lastName}
                          </div>
                          <div className="text-xs text-slate-400">
                            {p.specialism} · {p.country} · Set {p.setNo} ({p.setCode}) ·{' '}
                            {p.cappedStatus}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-display font-bold text-lg text-[#FFD700]">
                            {formatLakhs(p.reservePrice)}
                          </span>
                          <button
                            onClick={() => emitNominate(p.id)}
                            className="min-h-[40px] px-4 bg-[#FFD700] hover:bg-[#FFE44D] text-[#0A0F2C] font-display font-extrabold text-sm uppercase"
                          >
                            Nominate
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Desktop Sidebar (4 cols) */}
        <aside className="hidden lg:block lg:col-span-4 space-y-3">
          <div className="bg-[#121942] border border-white/15 p-4">
            <h3 className="font-display font-extrabold text-xl uppercase tracking-wider mb-3 flex items-center gap-2">
              <Users className="w-5 h-5 text-[#FFD700]" />
              Franchises ({state.teams.length})
            </h3>
            <div className="space-y-2">
              {state.teams.map((t) => {
                const f = getFranchiseByNameOrShort(t.franchise);
                const isHighest = highestTeamId === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setSelectedTeamModal(t)}
                    style={{ borderLeftColor: f?.primary || '#FFD700', borderLeftWidth: '5px' }}
                    className={`w-full text-left p-3 border transition-colors flex items-center justify-between ${
                      isHighest
                        ? 'bg-[#1B2559] border-[#FFD700]'
                        : 'bg-[#0A0F2C] border-white/10 hover:border-white/30'
                    }`}
                  >
                    <div>
                      <div className="font-display font-bold text-lg leading-tight">
                        {t.franchise}
                      </div>
                      <div className="text-xs text-slate-400">
                        {t.displayName} · {t.squadCount || 0}/{state.settings.maxSquad} players
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-display font-bold text-lg text-[#FFD700]">
                        {formatLakhs(t.purseRem)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        OS: {t.overseasCount || 0}/{state.settings.overseasCap}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
      </div>

      {/* Mobile Bottom Sheet for Purse Sidebar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#06091B] border-t border-white/20">
        <button
          onClick={() => setMobileSheetOpen(!mobileSheetOpen)}
          className="w-full h-14 px-4 flex items-center justify-between text-sm font-bold uppercase"
        >
          <span className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#FFD700]" />
            Teams & Purses ({state.teams.length})
          </span>
          {mobileSheetOpen ? <ChevronDown className="w-5 h-5" /> : <ChevronUp className="w-5 h-5" />}
        </button>

        {mobileSheetOpen && (
          <div className="max-h-72 overflow-y-auto p-3 space-y-2 border-t border-white/10">
            {state.teams.map((t) => {
              const f = getFranchiseByNameOrShort(t.franchise);
              return (
                <button
                  key={t.id}
                  onClick={() => setSelectedTeamModal(t)}
                  style={{ borderLeftColor: f?.primary || '#FFD700', borderLeftWidth: '5px' }}
                  className="w-full text-left p-3 bg-[#121942] border border-white/10 flex items-center justify-between"
                >
                  <div>
                    <div className="font-display font-bold text-base">{t.franchise}</div>
                    <div className="text-xs text-slate-400">
                      {t.squadCount || 0}/{state.settings.maxSquad} · OS {t.overseasCount || 0}
                    </div>
                  </div>
                  <div className="font-display font-bold text-lg text-[#FFD700]">
                    {formatLakhs(t.purseRem)}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Squad Modal */}
      {selectedTeamModal && (
        <SquadModal
          team={selectedTeamModal}
          entries={squads.filter((s) => s.teamId === selectedTeamModal.id)}
          maxSquad={state.settings.maxSquad}
          overseasCap={state.settings.overseasCap}
          onClose={() => setSelectedTeamModal(null)}
        />
      )}

      {/* Custom Player Modal */}
      {customPlayerModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddCustomPlayer}
            className="w-full max-w-md bg-[#121942] border border-white/20 p-5 space-y-3"
          >
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <h3 className="font-display font-bold text-2xl uppercase">Add Custom Player</h3>
              <button type="button" onClick={() => setCustomPlayerModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="First Name"
                value={cpForm.firstName}
                onChange={(e) => setCpForm({ ...cpForm, firstName: e.target.value })}
                className="h-10 px-3 bg-[#0A0F2C] border border-white/20 text-sm"
              />
              <input
                required
                placeholder="Last Name"
                value={cpForm.lastName}
                onChange={(e) => setCpForm({ ...cpForm, lastName: e.target.value })}
                className="h-10 px-3 bg-[#0A0F2C] border border-white/20 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="Country"
                value={cpForm.country}
                onChange={(e) => setCpForm({ ...cpForm, country: e.target.value })}
                className="h-10 px-3 bg-[#0A0F2C] border border-white/20 text-sm"
              />
              <input
                type="number"
                required
                placeholder="Age"
                value={cpForm.age}
                onChange={(e) => setCpForm({ ...cpForm, age: Number(e.target.value) })}
                className="h-10 px-3 bg-[#0A0F2C] border border-white/20 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={cpForm.specialism}
                onChange={(e) => setCpForm({ ...cpForm, specialism: e.target.value })}
                className="h-10 px-2 bg-[#0A0F2C] border border-white/20 text-sm"
              >
                <option value="BATTER">BATTER</option>
                <option value="BOWLER">BOWLER</option>
                <option value="ALL-ROUNDER">ALL-ROUNDER</option>
                <option value="WICKETKEEPER">WICKETKEEPER</option>
              </select>
              <input
                type="number"
                required
                min={20}
                step={10}
                placeholder="Base Price (Lakhs)"
                value={cpForm.reservePrice}
                onChange={(e) => setCpForm({ ...cpForm, reservePrice: Number(e.target.value) })}
                className="h-10 px-3 bg-[#0A0F2C] border border-white/20 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] bg-[#FFD700] text-[#0A0F2C] font-display font-extrabold uppercase"
            >
              Add to Pool
            </button>
          </form>
        </div>
      )}
    </main>
  );
}
