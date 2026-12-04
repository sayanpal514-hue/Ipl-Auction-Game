'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { FRANCHISES, formatLakhs, type RoomFullState } from '@ipl/shared';
import {
  apiFetch,
  getDisplayName,
  getOrCreatePlayerId,
  getSocket,
  setDisplayName as saveDisplayName,
} from '@/lib/api';
import { Copy, Check, Eye, Play, Crown, Users } from 'lucide-react';

export default function LobbyPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = String(params.code || '').toUpperCase();

  const [state, setState] = useState<RoomFullState | null>(null);
  const [playerId, setPlayerId] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const fetchState = useCallback(async () => {
    try {
      const data = await apiFetch<RoomFullState>(`/api/rooms/${code}`);
      setState(data);
      if (data.status === 'active') {
        router.replace(`/room/${code}/auction`);
      } else if (data.status === 'ended') {
        router.replace(`/room/${code}/results`);
      }
    } catch (err: any) {
      setError(err.message || 'Room not found');
    } finally {
      setLoading(false);
    }
  }, [code, router]);

  useEffect(() => {
    const pid = getOrCreatePlayerId();
    setPlayerId(pid);
    setName(getDisplayName());
    fetchState();

    const socket = getSocket();
    socket.emit('room:join', { roomCode: code, playerId: pid });

    const onUpdate = () => fetchState();
    const onStarted = () => router.push(`/room/${code}/auction`);

    socket.on('room:player_update', onUpdate);
    socket.on('auction:started', onStarted);

    return () => {
      socket.off('room:player_update', onUpdate);
      socket.off('auction:started', onStarted);
    };
  }, [code, fetchState, router]);

  const myTeam = state?.teams.find((t) => t.playerId === playerId);

  const handleJoinFranchise = async (franchiseName: string) => {
    if (!name.trim()) {
      setError('Enter your display name first');
      return;
    }
    setJoining(true);
    setError('');
    saveDisplayName(name.trim());
    try {
      const res = await apiFetch<{ state: RoomFullState }>(`/api/rooms/${code}/join`, {
        method: 'POST',
        body: JSON.stringify({
          playerId,
          displayName: name.trim(),
          franchise: franchiseName,
          role: 'team',
        }),
      });
      setState(res.state);
      getSocket().emit('room:join', {
        roomCode: code,
        playerId,
        displayName: name.trim(),
        franchise: franchiseName,
      });
    } catch (err: any) {
      setError(err.message || 'Could not claim franchise');
    } finally {
      setJoining(false);
    }
  };

  const handleJoinSpectator = async () => {
    const spectName = name.trim() || 'Spectator';
    saveDisplayName(spectName);
    setJoining(true);
    try {
      await apiFetch(`/api/rooms/${code}/join`, {
        method: 'POST',
        body: JSON.stringify({
          playerId,
          displayName: spectName,
          role: 'spectator',
        }),
      });
      router.push(`/room/${code}/auction`);
    } catch (err: any) {
      setError(err.message || 'Could not join as spectator');
    } finally {
      setJoining(false);
    }
  };

  const handleStart = async () => {
    try {
      await apiFetch(`/api/rooms/${code}/start`, {
        method: 'PATCH',
        body: JSON.stringify({ playerId }),
      });
      router.push(`/room/${code}/auction`);
    } catch (err: any) {
      setError(err.message || 'Cannot start auction');
    }
  };

  const copyInvite = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (loading) {
    return (
      <main className="min-h-screen bg-[#0A0F2C] text-white flex items-center justify-center">
        <div className="font-display text-2xl uppercase tracking-wider text-[#FFD700]">
          Loading Lobby...
        </div>
      </main>
    );
  }

  if (!state) {
    return (
      <main className="min-h-screen bg-[#0A0F2C] text-white flex flex-col items-center justify-center p-4">
        <p className="text-red-400 text-lg mb-4">{error || 'Room not found'}</p>
        <button
          onClick={() => router.push('/')}
          className="px-6 py-3 bg-[#FFD700] text-[#0A0F2C] font-bold uppercase"
        >
          Go Home
        </button>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#0A0F2C] text-white px-4 py-6 sm:py-10">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-white/15 bg-[#121942] p-5">
          <div>
            <div className="flex items-center gap-3">
              <span className="text-xs uppercase tracking-widest text-slate-400">
                Room Code
              </span>
              <span className="font-display font-extrabold text-3xl text-[#FFD700] tracking-widest">
                {code}
              </span>
              <button
                onClick={copyInvite}
                className="p-2 border border-white/15 hover:border-[#FFD700] text-slate-300"
                title="Copy lobby link"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-xs text-slate-300 mt-1">
              Purse: {formatLakhs(state.settings.purseLakhs)} · Timer: {state.settings.timerSecs}s ·
              RTM: {state.settings.rtmEnabled ? 'ON' : 'OFF'} · Teams: {state.teams.length}/{state.settings.maxTeams}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={handleJoinSpectator}
              disabled={joining}
              className="min-h-[44px] px-4 border border-white/20 hover:border-white/40 text-sm font-semibold flex items-center gap-2"
            >
              <Eye className="w-4 h-4" /> Watch as Spectator ({state.spectators.length})
            </button>

            {myTeam?.isHost && (
              <button
                onClick={handleStart}
                disabled={state.teams.length < 2}
                className="min-h-[44px] px-6 bg-[#FFD700] hover:bg-[#FFE44D] text-[#0A0F2C] font-display font-extrabold text-lg uppercase tracking-wider flex items-center gap-2 disabled:opacity-40"
              >
                <Play className="w-4 h-4 fill-current" />
                Start Auction
              </button>
            )}
          </div>
        </div>

        {/* Display Name Input */}
        <div className="border border-white/15 bg-[#121942] p-4 flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex-1">
            <label className="block text-xs uppercase tracking-wider text-slate-400 mb-1">
              Your Display Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Rohit"
              maxLength={24}
              className="w-full h-11 px-3 bg-[#0A0F2C] border border-white/20 text-white focus:outline-none focus:border-[#FFD700]"
            />
          </div>
          <div className="text-xs text-slate-300 flex items-center gap-2">
            <Users className="w-4 h-4 text-[#FFD700]" />
            {myTeam ? (
              <span>
                You claimed <strong className="text-[#FFD700]">{myTeam.franchise}</strong>
              </span>
            ) : (
              <span>Click an available franchise slot below to claim it</span>
            )}
          </div>
        </div>

        {error && (
          <div className="p-3 bg-red-500/20 border border-red-500/50 text-red-200 text-sm">
            {error}
          </div>
        )}

        {/* 10 Franchise Slots */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {FRANCHISES.map((f) => {
            const claimed = state.teams.find((t) => t.franchise === f.name);
            const isMine = claimed?.playerId === playerId;
            return (
              <button
                key={f.name}
                type="button"
                disabled={joining || (Boolean(claimed) && !isMine)}
                onClick={() => !claimed && handleJoinFranchise(f.name)}
                style={{ borderLeftColor: f.primary, borderLeftWidth: '6px' }}
                className={`text-left p-4 border transition-all min-h-[120px] flex flex-col justify-between ${
                  isMine
                    ? 'bg-[#1B2559] border-[#FFD700]'
                    : claimed
                    ? 'bg-[#06091B]/70 border-white/10 opacity-80 cursor-default'
                    : 'bg-[#121942] border-white/15 hover:border-[#FFD700] active:scale-[0.99]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span
                      className="inline-block px-2 py-0.5 text-[11px] font-bold uppercase mb-1.5"
                      style={{ backgroundColor: f.primary, color: f.textOnPrimary }}
                    >
                      {f.short}
                    </span>
                    <div className="font-display font-bold text-lg leading-tight">
                      {f.name}
                    </div>
                  </div>
                  {claimed?.isHost && (
                    <Crown className="w-4 h-4 text-[#FFD700] shrink-0" />
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between">
                  {claimed ? (
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 bg-[#FFD700] text-[#0A0F2C] font-bold text-xs flex items-center justify-center">
                        {claimed.displayName.slice(0, 2).toUpperCase()}
                      </span>
                      <span className="text-sm font-medium truncate max-w-[110px]">
                        {claimed.displayName}
                      </span>
                    </div>
                  ) : (
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#FFD700]">
                      Click to Claim
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </main>
  );
}
