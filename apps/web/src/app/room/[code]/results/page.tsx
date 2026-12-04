'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  formatLakhs,
  getCountryFlag,
  getFranchiseByNameOrShort,
  type Player,
  type SquadEntry,
} from '@ipl/shared';
import { apiFetch } from '@/lib/api';
import {
  Trophy,
  Download,
  Share2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  Home,
} from 'lucide-react';

interface LeaderboardTeam {
  teamId: string;
  franchise: string;
  displayName: string;
  playersBought: number;
  overseasCount: number;
  totalSpent: number;
  purseRem: number;
  squad: SquadEntry[];
}

interface ResultsResponse {
  roomCode: string;
  status: string;
  leaderboard: LeaderboardTeam[];
  unsoldPlayers: Player[];
}

export default function ResultsPage() {
  const params = useParams<{ code: string }>();
  const code = String(params.code || '').toUpperCase();

  const [results, setResults] = useState<ResultsResponse | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [unsoldRole, setUnsoldRole] = useState('All');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<ResultsResponse>(`/api/rooms/${code}/results`)
      .then(setResults)
      .finally(() => setLoading(false));
  }, [code]);

  const exportCsv = () => {
    if (!results) return;
    const lines = ['Franchise,Owner,Player,Country,Role,Sold Price (Lakhs),RTM'];
    for (const team of results.leaderboard) {
      for (const s of team.squad) {
        lines.push(
          `"${team.franchise}","${team.displayName}","${s.player?.firstName} ${s.player?.lastName}","${s.player?.country}","${s.player?.specialism}",${s.soldPrice},${s.rtmUsed}`
        );
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ipl-auction-${code}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shareText = results
    ? `IPL Auction Live (Room ${code}) Results!\n` +
      results.leaderboard
        .map(
          (t, i) =>
            `${i + 1}. ${t.franchise}: ${t.playersBought} players (${formatLakhs(t.totalSpent)} spent)`
        )
        .join('\n')
    : '';

  if (loading) {
    return (
      <main className="min-h-screen bg-[#0A0F2C] text-white flex items-center justify-center">
        <span className="font-display text-2xl uppercase text-[#FFD700]">
          Loading Final Scoreboard...
        </span>
      </main>
    );
  }

  if (!results) {
    return (
      <main className="min-h-screen bg-[#0A0F2C] text-white flex items-center justify-center">
        <p>Results not found.</p>
      </main>
    );
  }

  const filteredUnsold =
    unsoldRole === 'All'
      ? results.unsoldPlayers
      : results.unsoldPlayers.filter((p) => p.specialism === unsoldRole);

  return (
    <main className="min-h-screen bg-[#0A0F2C] text-white px-4 py-8">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-white/15 bg-[#121942] p-6">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#FFD700] mb-1">
              <Trophy className="w-4 h-4" /> Final Scoreboard · Room {code}
            </div>
            <h1 className="font-display font-extrabold text-4xl uppercase">
              Auction Results
            </h1>
          </div>

          <div className="flex flex-wrap gap-2">
            <a
              href={`/api/export-card?code=${code}`}
              className="min-h-[44px] px-4 bg-[#FFD700] hover:bg-[#FFE44D] text-[#0A0F2C] font-display font-extrabold uppercase flex items-center gap-2"
            >
              <Download className="w-4 h-4" /> PNG Card
            </a>
            <button
              onClick={exportCsv}
              className="min-h-[44px] px-4 border border-white/20 hover:border-[#FFD700] text-sm font-semibold flex items-center gap-2"
            >
              <FileSpreadsheet className="w-4 h-4" /> CSV
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
              target="_blank"
              rel="noreferrer"
              className="min-h-[44px] px-4 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold flex items-center gap-2"
            >
              <Share2 className="w-4 h-4" /> WhatsApp
            </a>
            <a
              href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`}
              target="_blank"
              rel="noreferrer"
              className="min-h-[44px] px-4 bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold flex items-center gap-2"
            >
              <Share2 className="w-4 h-4" /> X / Twitter
            </a>
            <Link
              href="/"
              className="min-h-[44px] px-4 border border-white/20 text-sm font-semibold flex items-center gap-2"
            >
              <Home className="w-4 h-4" /> Home
            </Link>
          </div>
        </div>

        {/* Leaderboard */}
        <div className="space-y-3">
          {results.leaderboard.map((team, idx) => {
            const f = getFranchiseByNameOrShort(team.franchise);
            const isOpen = Boolean(expanded[team.teamId]);
            return (
              <div
                key={team.teamId}
                style={{ borderLeftColor: f?.primary || '#FFD700', borderLeftWidth: '6px' }}
                className="bg-[#121942] border border-white/15"
              >
                <button
                  onClick={() =>
                    setExpanded((prev) => ({ ...prev, [team.teamId]: !prev[team.teamId] }))
                  }
                  className="w-full p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-display font-extrabold text-2xl text-[#FFD700] w-8">
                      #{idx + 1}
                    </span>
                    <div>
                      <div className="font-display font-extrabold text-2xl uppercase">
                        {team.franchise}
                      </div>
                      <div className="text-xs text-slate-400">
                        Owner: {team.displayName} · Overseas: {team.overseasCount}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-6 text-sm">
                    <div>
                      <div className="text-[11px] text-slate-400 uppercase">Players</div>
                      <div className="font-display font-bold text-xl">{team.playersBought}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400 uppercase">Spent</div>
                      <div className="font-display font-bold text-xl text-[#FFD700]">
                        {formatLakhs(team.totalSpent)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400 uppercase">Remaining</div>
                      <div className="font-display font-bold text-xl">
                        {formatLakhs(team.purseRem)}
                      </div>
                    </div>
                    {isOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                  </div>
                </button>

                {isOpen && (
                  <div className="p-4 pt-0 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 mt-3">
                    {team.squad.length === 0 ? (
                      <p className="text-sm text-slate-400 py-2">No players bought.</p>
                    ) : (
                      team.squad.map((s) => (
                        <div
                          key={s.id}
                          className="p-3 bg-[#0A0F2C] border border-white/10 flex items-center justify-between"
                        >
                          <div>
                            <div className="font-semibold text-sm">
                              {getCountryFlag(s.player?.country)} {s.player?.firstName}{' '}
                              {s.player?.lastName}
                            </div>
                            <div className="text-xs text-slate-400">
                              {s.player?.specialism} {s.rtmUsed ? '· RTM' : ''}
                            </div>
                          </div>
                          <div className="font-display font-bold text-lg text-[#FFD700]">
                            {formatLakhs(s.soldPrice)}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Unsold Players */}
        <div className="bg-[#121942] border border-white/15 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display font-extrabold text-2xl uppercase">
              Unsold Players ({filteredUnsold.length})
            </h2>
            <select
              value={unsoldRole}
              onChange={(e) => setUnsoldRole(e.target.value)}
              className="h-10 px-3 bg-[#0A0F2C] border border-white/20 text-sm"
            >
              <option value="All">All Roles</option>
              <option value="BATTER">Batter</option>
              <option value="BOWLER">Bowler</option>
              <option value="ALL-ROUNDER">All-Rounder</option>
              <option value="WICKETKEEPER">Wicketkeeper</option>
            </select>
          </div>

          <div className="max-h-80 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {filteredUnsold.map((p) => (
              <div
                key={p.id}
                className="p-3 bg-[#0A0F2C] border border-white/10 flex items-center justify-between text-sm"
              >
                <div>
                  <div className="font-semibold">
                    {getCountryFlag(p.country)} {p.firstName} {p.lastName}
                  </div>
                  <div className="text-xs text-slate-400">
                    {p.specialism} · {p.country}
                  </div>
                </div>
                <span className="font-display font-bold text-slate-300">
                  {formatLakhs(p.reservePrice)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
