'use client';

import {
  formatLakhs,
  getCountryFlag,
  getFranchiseByNameOrShort,
  isOverseas,
  type RoomTeam,
  type Specialism,
  type SquadEntry,
} from '@ipl/shared';
import { X } from 'lucide-react';

const GROUPS: { title: string; role: Specialism }[] = [
  { title: 'BATTERS', role: 'BATTER' },
  { title: 'ALL-ROUNDERS', role: 'ALL-ROUNDER' },
  { title: 'WICKETKEEPERS', role: 'WICKETKEEPER' },
  { title: 'BOWLERS', role: 'BOWLER' },
];

export function SquadModal({
  team,
  entries,
  maxSquad,
  overseasCap,
  onClose,
}: {
  team: RoomTeam;
  entries: SquadEntry[];
  maxSquad: number;
  overseasCap: number;
  onClose: () => void;
}) {
  const f = getFranchiseByNameOrShort(team.franchise);
  const overseasCount = entries.filter((e) => isOverseas(e.player?.country)).length;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="w-full max-w-3xl max-h-[85vh] bg-[#121942] border border-white/20 flex flex-col">
        <div
          style={{ borderLeftColor: f?.primary || '#FFD700', borderLeftWidth: '8px' }}
          className="p-4 sm:p-5 border-b border-white/15 flex items-center justify-between"
        >
          <div>
            <h3 className="font-display font-extrabold text-2xl sm:text-3xl uppercase">
              {team.franchise}
            </h3>
            <p className="text-xs sm:text-sm text-slate-300">
              Owner: {team.displayName} · Purse Rem:{' '}
              <strong className="text-[#FFD700]">{formatLakhs(team.purseRem)}</strong> · Squad:{' '}
              <strong>
                {entries.length}/{maxSquad}
              </strong>{' '}
              · Overseas:{' '}
              <strong>
                {overseasCount}/{overseasCap}
              </strong>
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-11 h-11 flex items-center justify-center border border-white/20 hover:border-[#FFD700]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto space-y-6">
          {entries.length === 0 ? (
            <p className="text-slate-400 text-center py-8">
              No players bought yet.
            </p>
          ) : (
            GROUPS.map((g) => {
              const items = entries.filter((e) => e.player?.specialism === g.role);
              if (items.length === 0) return null;
              return (
                <div key={g.role}>
                  <h4 className="font-display font-bold text-sm uppercase tracking-widest text-[#FFD700] mb-2">
                    {g.title} ({items.length})
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {items.map((e) => (
                      <div
                        key={e.id}
                        className="p-3 bg-[#0A0F2C] border border-white/10 flex items-center justify-between"
                      >
                        <div>
                          <div className="font-semibold text-sm">
                            {getCountryFlag(e.player?.country)} {e.player?.firstName}{' '}
                            {e.player?.lastName}
                          </div>
                          <div className="text-xs text-slate-400">
                            {e.player?.country} {e.rtmUsed ? '· RTM' : ''}
                          </div>
                        </div>
                        <div className="font-display font-bold text-lg text-[#FFD700]">
                          {formatLakhs(e.soldPrice)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
