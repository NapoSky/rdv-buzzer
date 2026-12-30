import React, { useEffect, useState } from 'react';
import { cn } from '../ui/cn';

interface Countdown {
  remainingMs?: number;
  running?: boolean;
  receivedAt?: number;
  /** Durée de l'anneau plein ; absente : dix secondes. */
  totalMs?: number;
}

const DEFAULT_TOTAL_MS = 10_000;
const URGENT_S = 3;

/** Secondes restantes, figées pendant un buzz ou une pause. */
export function useRoundSeconds(round: Countdown | null) {
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    setNow(Date.now());
    if (!round?.running) return;
    const interval = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(interval);
  }, [round]);

  if (round?.remainingMs === undefined) return null;
  const elapsed = round.running ? Math.max(0, now - (round.receivedAt ?? now)) : 0;
  return Math.max(0, round.remainingMs - elapsed) / 1000;
}

/** Compte à rebours pour répondre : l'anneau se vide, puis vire au rouge. La taille vient de `className`. */
const RoundClock = ({ round, className }: { round: Countdown; className?: string }) => {
  const seconds = useRoundSeconds(round) ?? 0;
  const shown = Math.ceil(seconds);
  const urgent = shown <= URGENT_S;

  return (
    <div className={cn('tw:relative tw:aspect-square tw:shrink-0 tw:[container-type:size]', className)} role="timer" aria-label={`${shown} secondes restantes`}>
      <svg className="tw:absolute tw:inset-0 tw:size-full tw:-rotate-90" viewBox="0 0 100 100" aria-hidden="true">
        <circle className="tw:fill-white tw:stroke-gray-500/25 tw:[stroke-width:9] tw:dark:fill-[#1b2740]" cx="50" cy="50" r="44" />
        <circle
          className={cn('tw:fill-none tw:[stroke-linecap:round] tw:[stroke-width:9] tw:[transition:stroke-dashoffset_0.1s_linear,stroke_0.4s]', urgent ? 'tw:stroke-danger' : shown <= 6 ? 'tw:stroke-warning' : 'tw:stroke-success')}
          cx="50"
          cy="50"
          r="44"
          pathLength="100"
          strokeDasharray="100"
          strokeDashoffset={100 - Math.min(100, seconds * 1000 / (round.totalMs ?? DEFAULT_TOTAL_MS) * 100)}
        />
      </svg>
      {/* La clé relance l'animation à chaque seconde */}
      <span
        key={shown}
        className={cn('tw:absolute tw:inset-0 tw:flex tw:items-center tw:justify-center tw:text-[52cqh] tw:font-black tw:leading-none tw:tabular-nums tw:motion-safe:animate-lyrics-tick', urgent && 'tw:text-danger')}
      >
        {shown}
      </span>
    </div>
  );
};

export default RoundClock;
