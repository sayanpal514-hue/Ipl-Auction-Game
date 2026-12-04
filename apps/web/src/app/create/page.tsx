'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check, Copy, Sparkles } from 'lucide-react';
import { apiFetch } from '@/lib/api';

const ALL_SETS = Array.from({ length: 39 }, (_, i) => i + 1);

export default function CreateRoomPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);

  // Step 1
  const [maxTeams, setMaxTeams] = useState(10);
  const [purseCr, setPurseCr] = useState(100);

  // Step 2
  const [allSets, setAllSets] = useState(true);
  const [selectedSets, setSelectedSets] = useState<number[]>([]);

  // Step 3
  const [timerSecs, setTimerSecs] = useState(15);
  const [rtmEnabled, setRtmEnabled] = useState(true);
  const [overseasCap, setOverseasCap] = useState(8);
  const [maxSquad, setMaxSquad] = useState(25);

  // Step 4 / Result
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const toggleSet = (s: number) => {
    setSelectedSets((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s].sort((a, b) => a - b)
    );
  };

  const handleCreate = async () => {
    setCreating(true);
    setError('');
    try {
      const res = await apiFetch<{ room: { code: string } }>('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({
          maxTeams,
          purseLakhs: purseCr * 100,
          timerSecs,
          rtmEnabled,
          overseasCap,
          maxSquad,
          selectedSets: allSets ? [] : selectedSets,
        }),
      });
      setCreatedCode(res.room.code);
    } catch (err: any) {
      setError(err.message || 'Failed to create room');
    } finally {
      setCreating(false);
    }
  };

  const shareUrl =
    typeof window !== 'undefined' && createdCode
      ? `${window.location.origin}/room/${createdCode}/lobby`
      : '';

  const copyLink = () => {
    if (!shareUrl) return;
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <main className="min-h-screen bg-[#0A0F2C] text-white px-4 py-8 sm:py-12">
      <div className="max-w-2xl mx-auto">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-[#FFD700] mb-6"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Home
        </Link>

        <div className="border border-white/15 bg-[#121942] p-6 sm:p-8">
          <div className="flex items-center justify-between border-b border-white/10 pb-4 mb-6">
            <div>
              <h1 className="font-display font-extrabold text-3xl sm:text-4xl uppercase">
                Room Setup
              </h1>
              <p className="text-xs text-slate-400 mt-1">
                Configure your private IPL auction rules
              </p>
            </div>
            {!createdCode && (
              <span className="font-display font-bold text-lg text-[#FFD700]">
                STEP {step} / 4
              </span>
            )}
          </div>

          {createdCode ? (
            <div className="text-center py-6 space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 bg-emerald-500/20 text-emerald-300 text-xs font-semibold uppercase tracking-wider">
                <Sparkles className="w-4 h-4" /> Room Ready
              </div>
              <div>
                <p className="text-sm text-slate-400 uppercase tracking-wider mb-2">
                  Share this Room Code
                </p>
                <div className="font-display font-extrabold text-6xl tracking-[0.2em] text-[#FFD700]">
                  {createdCode}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <button
                  onClick={copyLink}
                  className="min-h-[48px] px-5 bg-[#0A0F2C] border border-white/20 hover:border-[#FFD700] flex items-center justify-center gap-2 text-sm font-semibold"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  {copied ? 'Link Copied!' : 'Copy Invite Link'}
                </button>
                <button
                  onClick={() => router.push(`/room/${createdCode}/lobby`)}
                  className="min-h-[48px] px-8 bg-[#FFD700] hover:bg-[#FFE44D] text-[#0A0F2C] font-display font-extrabold text-lg uppercase tracking-wider flex items-center justify-center gap-2"
                >
                  Enter Lobby <ArrowRight className="w-5 h-5" />
                </button>
              </div>
            </div>
          ) : (
            <>
              {step === 1 && (
                <div className="space-y-6">
                  <div>
                    <div className="flex justify-between mb-2">
                      <label className="text-sm font-semibold uppercase tracking-wider">
                        Number of Teams
                      </label>
                      <span className="font-display font-bold text-2xl text-[#FFD700]">
                        {maxTeams} Teams
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={10}
                      value={maxTeams}
                      onChange={(e) => setMaxTeams(Number(e.target.value))}
                      className="w-full accent-[#FFD700]"
                    />
                    <div className="flex justify-between text-xs text-slate-400 mt-1">
                      <span>2</span>
                      <span>10</span>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between mb-2">
                      <label className="text-sm font-semibold uppercase tracking-wider">
                        Purse per Team
                      </label>
                      <span className="font-display font-bold text-2xl text-[#FFD700]">
                        ₹{purseCr} Cr
                      </span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={120}
                      step={5}
                      value={purseCr}
                      onChange={(e) => setPurseCr(Number(e.target.value))}
                      className="w-full accent-[#FFD700]"
                    />
                    <div className="flex justify-between text-xs text-slate-400 mt-1">
                      <span>₹20 Cr</span>
                      <span>₹120 Cr</span>
                    </div>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-semibold uppercase tracking-wider">
                        Player Pool (Sets 1–39)
                      </h2>
                      <p className="text-xs text-slate-400">
                        All 282 real players or pick specific sets
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAllSets(!allSets)}
                      className={`px-4 py-2 text-xs font-bold uppercase border ${
                        allSets
                          ? 'bg-[#FFD700] text-[#0A0F2C] border-[#FFD700]'
                          : 'bg-[#0A0F2C] text-white border-white/20'
                      }`}
                    >
                      {allSets ? 'All Sets Selected' : 'Use All Sets'}
                    </button>
                  </div>

                  {!allSets && (
                    <div className="grid grid-cols-6 sm:grid-cols-8 gap-2 max-h-60 overflow-y-auto p-2 bg-[#0A0F2C] border border-white/10">
                      {ALL_SETS.map((s) => {
                        const active = selectedSets.includes(s);
                        return (
                          <button
                            key={s}
                            type="button"
                            onClick={() => toggleSet(s)}
                            className={`h-10 text-xs font-bold border transition-colors ${
                              active
                                ? 'bg-[#FFD700] text-[#0A0F2C] border-[#FFD700]'
                                : 'bg-[#121942] text-slate-300 border-white/10 hover:border-white/30'
                            }`}
                          >
                            S{s}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {step === 3 && (
                <div className="space-y-6">
                  <div>
                    <div className="flex justify-between mb-2">
                      <label className="text-sm font-semibold uppercase tracking-wider">
                        Countdown Timer
                      </label>
                      <span className="font-display font-bold text-xl text-[#FFD700]">
                        {timerSecs}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={30}
                      step={5}
                      value={timerSecs}
                      onChange={(e) => setTimerSecs(Number(e.target.value))}
                      className="w-full accent-[#FFD700]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between mb-2">
                      <label className="text-sm font-semibold uppercase tracking-wider">
                        Overseas Cap
                      </label>
                      <span className="font-display font-bold text-xl text-[#FFD700]">
                        {overseasCap} Players
                      </span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={8}
                      value={overseasCap}
                      onChange={(e) => setOverseasCap(Number(e.target.value))}
                      className="w-full accent-[#FFD700]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between mb-2">
                      <label className="text-sm font-semibold uppercase tracking-wider">
                        Max Squad Size
                      </label>
                      <span className="font-display font-bold text-xl text-[#FFD700]">
                        {maxSquad} Players
                      </span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={25}
                      value={maxSquad}
                      onChange={(e) => setMaxSquad(Number(e.target.value))}
                      className="w-full accent-[#FFD700]"
                    />
                  </div>

                  <div className="flex items-center justify-between p-4 bg-[#0A0F2C] border border-white/10">
                    <div>
                      <div className="text-sm font-semibold uppercase">
                        Right to Match (RTM)
                      </div>
                      <div className="text-xs text-slate-400">
                        2026 IPL team gets 15s window to match winning bid
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRtmEnabled(!rtmEnabled)}
                      className={`px-4 py-2 text-xs font-bold uppercase border ${
                        rtmEnabled
                          ? 'bg-[#FFD700] text-[#0A0F2C] border-[#FFD700]'
                          : 'bg-[#121942] text-slate-300 border-white/20'
                      }`}
                    >
                      {rtmEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>
              )}

              {step === 4 && (
                <div className="space-y-4">
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                    Review Room Settings
                  </h2>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="p-3 bg-[#0A0F2C] border border-white/10">
                      <div className="text-xs text-slate-400">Teams</div>
                      <div className="font-display font-bold text-xl text-[#FFD700]">
                        {maxTeams} Franchises
                      </div>
                    </div>
                    <div className="p-3 bg-[#0A0F2C] border border-white/10">
                      <div className="text-xs text-slate-400">Purse</div>
                      <div className="font-display font-bold text-xl text-[#FFD700]">
                        ₹{purseCr} Cr
                      </div>
                    </div>
                    <div className="p-3 bg-[#0A0F2C] border border-white/10">
                      <div className="text-xs text-slate-400">Timer / RTM</div>
                      <div className="font-display font-bold text-xl">
                        {timerSecs}s · RTM {rtmEnabled ? 'ON' : 'OFF'}
                      </div>
                    </div>
                    <div className="p-3 bg-[#0A0F2C] border border-white/10">
                      <div className="text-xs text-slate-400">Squad Limits</div>
                      <div className="font-display font-bold text-xl">
                        Max {maxSquad} ({overseasCap} OS)
                      </div>
                    </div>
                  </div>
                  <div className="p-3 bg-[#0A0F2C] border border-white/10 text-sm">
                    <span className="text-slate-400">Player Pool: </span>
                    <span className="font-semibold">
                      {allSets
                        ? 'All 282 Players (Sets 1–39)'
                        : `${selectedSets.length} Selected Sets (${selectedSets.join(', ')})`}
                    </span>
                  </div>
                </div>
              )}

              {error && <p className="mt-4 text-sm text-red-400">{error}</p>}

              <div className="flex items-center justify-between mt-8 pt-6 border-t border-white/10">
                <button
                  type="button"
                  disabled={step === 1}
                  onClick={() => setStep((s) => Math.max(1, s - 1))}
                  className="min-h-[44px] px-5 border border-white/20 text-sm font-semibold disabled:opacity-30 hover:border-white/40"
                >
                  Back
                </button>

                {step < 4 ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (step === 2 && !allSets && selectedSets.length === 0) {
                        setError('Select at least one set or choose All Sets');
                        return;
                      }
                      setError('');
                      setStep((s) => s + 1);
                    }}
                    className="min-h-[44px] px-6 bg-[#FFD700] text-[#0A0F2C] font-display font-extrabold text-lg uppercase tracking-wider flex items-center gap-2"
                  >
                    Next <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={creating}
                    onClick={handleCreate}
                    className="min-h-[48px] px-8 bg-[#FFD700] hover:bg-[#FFE44D] text-[#0A0F2C] font-display font-extrabold text-lg uppercase tracking-wider disabled:opacity-50"
                  >
                    {creating ? 'Creating...' : 'Create Room'}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
