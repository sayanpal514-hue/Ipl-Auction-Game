'use client';

import { useEffect, useRef } from 'react';

export function CountdownRing({
  secondsLeft,
  totalSeconds,
  isRtm,
}: {
  secondsLeft: number;
  totalSeconds: number;
  isRtm?: boolean;
}) {
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const max = isRtm ? 15 : Math.max(1, totalSeconds);
  const progress = Math.max(0, Math.min(1, secondsLeft / max));
  const strokeDashoffset = circumference * (1 - progress);
  const urgent = secondsLeft > 0 && secondsLeft <= 5;
  const prevSecRef = useRef<number>(secondsLeft);

  // Subtle Web Audio API beep in last 5 seconds
  useEffect(() => {
    if (secondsLeft > 0 && secondsLeft <= 5 && prevSecRef.current !== secondsLeft) {
      prevSecRef.current = secondsLeft;
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = secondsLeft === 1 ? 880 : 660;
          gain.gain.value = 0.05;
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.08);
          setTimeout(() => ctx.close(), 150);
        }
      } catch {
        // Ignore audio errors if blocked by browser autoplay policy
      }
    } else {
      prevSecRef.current = secondsLeft;
    }
  }, [secondsLeft]);

  return (
    <div className="relative inline-flex items-center justify-center w-24 h-24 shrink-0">
      <svg className="w-24 h-24 -rotate-90" viewBox="0 0 96 96">
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke="#1B2559"
          strokeWidth="7"
        />
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke={urgent ? '#EF4444' : isRtm ? '#38BDF8' : '#FFD700'}
          strokeWidth="7"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="butt"
          className="transition-all duration-300"
          style={{
            filter: urgent
              ? 'drop-shadow(0 0 8px rgba(239,68,68,0.85))'
              : 'drop-shadow(0 0 8px rgba(255,215,0,0.6))',
          }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className={`font-display font-extrabold text-3xl leading-none ${
            urgent ? 'text-red-400 animate-pulse' : 'text-white'
          }`}
        >
          {secondsLeft}s
        </span>
        {isRtm && (
          <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
            RTM
          </span>
        )}
      </div>
    </div>
  );
}
