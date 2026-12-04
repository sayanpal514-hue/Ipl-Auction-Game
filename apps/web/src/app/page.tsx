'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Gavel, Users, Zap, Smartphone, ArrowRight, Trophy } from 'lucide-react';
import { getOrCreatePlayerId } from '@/lib/api';

export default function LandingPage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    getOrCreatePlayerId();
  }, []);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (cleaned.length !== 6) {
      setError('Enter a valid 6-character room code');
      return;
    }
    setError('');
    router.push(`/room/${cleaned}/lobby`);
  };

  return (
    <main className="min-h-screen bg-[#0A0F2C] text-white flex flex-col justify-between relative overflow-hidden">
      {/* Subtle stadium floodlight glow */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[420px] bg-[#FFD700]/10 blur-[120px] rounded-full" />

      {/* Top Bar */}
      <header className="relative z-10 border-b border-white/10 bg-[#06091B]/80 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-[#FFD700] text-[#0A0F2C] flex items-center justify-center font-display font-extrabold text-xl">
              <Gavel className="w-5 h-5" />
            </div>
            <span className="font-display font-extrabold text-2xl tracking-wide uppercase">
              IPL Auction <span className="text-[#FFD700]">Live</span>
            </span>
          </div>
          <Link
            href="/create"
            className="text-xs sm:text-sm font-semibold uppercase tracking-wider px-4 py-2 border border-[#FFD700]/50 text-[#FFD700] hover:bg-[#FFD700] hover:text-[#0A0F2C] transition-colors"
          >
            Host Auction
          </Link>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 py-16 sm:py-24 text-center flex-1 flex flex-col justify-center">
        <div className="inline-flex items-center gap-2 mx-auto mb-6 px-3.5 py-1.5 bg-[#121942] border border-[#FFD700]/30 text-[#FFD700] text-xs font-semibold uppercase tracking-widest">
          <Trophy className="w-3.5 h-3.5" />
          TATA IPL 2027 Official Pool · 282 Players
        </div>

        <h1 className="font-display font-extrabold text-5xl sm:text-7xl md:text-8xl uppercase tracking-tight leading-[0.95] mb-6">
          Run Your Own <br />
          <span className="text-[#FFD700]">IPL Auction</span>
        </h1>

        <p className="text-slate-300 text-base sm:text-xl max-w-2xl mx-auto mb-10 leading-relaxed">
          Create a private stadium room in seconds, pick your franchise, and battle friends in real-time bidding with live countdowns, RTM cards, and purse tracking.
        </p>

        {/* Feature Chips */}
        <div className="flex flex-wrap items-center justify-center gap-2.5 mb-12">
          {[
            { icon: Users, label: '10-player rooms' },
            { icon: Trophy, label: '282 real players' },
            { icon: Zap, label: 'Live bidding' },
            { icon: Smartphone, label: 'Mobile-first' },
          ].map(({ icon: Icon, label }) => (
            <span
              key={label}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#121942] border border-white/10 text-xs sm:text-sm font-medium text-slate-200"
            >
              <Icon className="w-4 h-4 text-[#FFD700]" />
              {label}
            </span>
          ))}
        </div>

        {/* Two CTAs */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-4 max-w-xl mx-auto w-full">
          <Link
            href="/create"
            className="min-h-[56px] px-8 bg-[#FFD700] hover:bg-[#FFE44D] text-[#0A0F2C] font-display font-extrabold text-xl uppercase tracking-wider flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
          >
            Create Room
            <ArrowRight className="w-5 h-5" />
          </Link>

          <form onSubmit={handleJoin} className="flex flex-1 min-h-[56px]">
            <input
              type="text"
              maxLength={6}
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase());
                setError('');
              }}
              placeholder="6-CHAR CODE"
              aria-label="Room Code"
              className="w-full min-h-[56px] px-4 bg-[#121942] border border-white/20 text-white placeholder:text-slate-400 font-display font-bold text-xl tracking-widest uppercase focus:outline-none focus:border-[#FFD700]"
            />
            <button
              type="submit"
              className="min-h-[56px] px-6 bg-white/10 hover:bg-white/20 border border-l-0 border-white/20 font-display font-bold text-lg uppercase tracking-wider text-white transition-colors whitespace-nowrap"
            >
              Join
            </button>
          </form>
        </div>

        {error && (
          <p className="mt-3 text-sm text-red-400 font-medium">{error}</p>
        )}

        <p className="mt-6 text-xs text-slate-400">
          No signup required · Anonymous session · Shareable 6-character code
        </p>
      </section>

      <footer className="relative z-10 border-t border-white/10 py-4 text-center text-xs text-slate-500">
        IPL Auction Live · Built for cricket fans · Non-commercial simulator
      </footer>
    </main>
  );
}
