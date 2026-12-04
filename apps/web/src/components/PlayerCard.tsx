'use client';

import {
  formatLakhs,
  getCountryFlag,
  getFranchiseByNameOrShort,
  type Player,
  type Specialism,
} from '@ipl/shared';

const ROLE_STYLES: Record<Specialism, string> = {
  BATTER: 'bg-blue-600 text-white',
  BOWLER: 'bg-red-600 text-white',
  'ALL-ROUNDER': 'bg-purple-600 text-white',
  WICKETKEEPER: 'bg-[#FFD700] text-[#0A0F2C]',
};

export function PlayerCard({
  player,
  currentBid,
  highestFranchise,
}: {
  player: Player;
  currentBid?: number;
  highestFranchise?: string | null;
}) {
  const ipl2026 = getFranchiseByNameOrShort(player.ipl2026Team);
  const accentColor = ipl2026?.primary || '#FFD700';

  return (
    <div
      style={{ borderLeftColor: accentColor, borderLeftWidth: '8px' }}
      className="bg-[#121942] border border-white/15 p-4 sm:p-6 relative"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        {/* Left: Avatar + Identity */}
        <div className="flex items-start gap-4">
          <div className="w-16 h-16 sm:w-20 sm:h-20 bg-[#0A0F2C] border border-white/15 flex items-center justify-center shrink-0 font-display font-extrabold text-2xl sm:text-3xl text-[#FFD700]">
            {player.firstName[0]}
            {player.lastName[0]}
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className={`px-2 py-0.5 text-[11px] font-bold uppercase ${ROLE_STYLES[player.specialism]}`}>
                {player.specialism}
              </span>
              <span className="px-2 py-0.5 text-[11px] font-semibold uppercase bg-white/10 text-slate-200">
                {player.cappedStatus}
              </span>
              <span className="px-2 py-0.5 text-[11px] font-semibold uppercase bg-[#0A0F2C] text-slate-300 border border-white/10">
                Set {player.setNo} · {player.setCode}
              </span>
            </div>

            <h2 className="font-display font-extrabold text-3xl sm:text-4xl uppercase tracking-tight leading-none">
              {player.firstName} {player.lastName}
            </h2>

            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-300">
              <span>
                {getCountryFlag(player.country)} {player.country}
              </span>
              <span>· Age {player.age}</span>
              {player.stateAssociation && <span>· {player.stateAssociation}</span>}
            </div>

            <div className="mt-1.5 text-xs sm:text-sm text-slate-300 font-medium">
              {player.battingStyle || 'RHB'}
              {player.bowlingStyle ? ` · ${player.bowlingStyle}` : ''}
            </div>
          </div>
        </div>

        {/* Right: Reserve Price & Current Bid */}
        <div className="flex sm:flex-col items-end justify-between sm:text-right border-t sm:border-t-0 pt-3 sm:pt-0 border-white/10 shrink-0">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Reserve Price
            </div>
            <div className="font-display font-extrabold text-2xl sm:text-3xl text-white">
              {formatLakhs(player.reservePrice)}
            </div>
          </div>

          {currentBid !== undefined && currentBid > 0 && (
            <div className="sm:mt-3">
              <div className="text-[11px] uppercase tracking-wider text-[#FFD700]">
                Current Bid {highestFranchise ? `(${highestFranchise})` : ''}
              </div>
              <div className="font-display font-extrabold text-3xl sm:text-4xl text-[#FFD700]">
                {formatLakhs(currentBid)}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Stats Strip */}
      <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
        <div className="flex items-center gap-4">
          <span>
            <strong className="text-white">T</strong>({player.testCaps})
          </span>
          <span>
            <strong className="text-white">O</strong>({player.odiCaps})
          </span>
          <span>
            <strong className="text-white">T20</strong>({player.t20Caps})
          </span>
          {player.iplCaps !== undefined && player.iplCaps > 0 && (
            <span>
              <strong className="text-white">IPL</strong>({player.iplCaps})
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-slate-400">2026 IPL Team:</span>
          {ipl2026 ? (
            <span
              className="px-2 py-0.5 font-bold uppercase text-[11px]"
              style={{ backgroundColor: ipl2026.primary, color: ipl2026.textOnPrimary }}
            >
              {ipl2026.short}
            </span>
          ) : (
            <span className="text-slate-400">—</span>
          )}
        </div>
      </div>
    </div>
  );
}
