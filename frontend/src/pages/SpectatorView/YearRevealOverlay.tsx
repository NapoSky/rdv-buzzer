import { useEffect, useState } from 'react';
import type { YearRound } from '../../types/game';
import { cn } from '../../components/ui/cn';
import FadeOut from './FadeOut';
import { Mascot, overlayFrameClass, overlayContentClass, overlayTitleClass, purpleOverlayBackground } from './overlayParts';

// Le fondu de sortie de 450 ms complète les 7 secondes.
const REVEAL_MS = 6_550;
const ROLL_MS = 2_400;
const ROLL_STAGGER_MS = 320;
const REEL_LENGTH = 16;
const REEL_START_OFFSET = 10 - (REEL_LENGTH - 1) % 10;

function YearRevealOverlay({ round }: { round: YearRound | null }) {
  const phase = round?.phase;
  const [previousPhase, setPreviousPhase] = useState(phase);
  const [visible, setVisible] = useState(false);

  if (phase !== previousPhase) {
    setPreviousPhase(phase);
    // Un spectateur qui rejoint après la révélation voit le résultat sur la scène.
    setVisible(previousPhase === 'playing' && phase === 'revealed');
  }

  useEffect(() => {
    if (!visible) return;
    const timeout = window.setTimeout(() => setVisible(false), REVEAL_MS);
    return () => window.clearTimeout(timeout);
  }, [visible]);

  const year = round?.year;
  const digits = year === undefined ? [] : Array.from(String(year), Number);
  const results = round?.results ?? [];
  const exact = results.filter(result => result.year === year).length;
  const closest = results[0];
  const gap = closest && year !== undefined ? Math.abs(closest.year - year) : undefined;
  const summary = exact ? `${exact} réponse${exact === 1 ? ' exacte' : 's exactes'}`
    : gap === undefined ? 'Aucune réponse' : `Meilleure estimation à ${gap} an${gap === 1 ? '' : 's'}`;

  return (
    <FadeOut>
      {visible && year !== undefined ? (
        <section
          aria-label="Résultat de la manche"
          className={cn(overlayFrameClass, purpleOverlayBackground, 'tw:z-[1100] tw:motion-safe:animate-buzz-flash tw:[--fade-out-duration:0.45s] tw:motion-reduce:[--fade-out-duration:1ms]')}
        >
          <div className={cn(overlayContentClass, 'tw:w-full')}>
            <Mascot className="tw:h-[min(20vh,32vw)]" imageClass="tw:motion-safe:animate-mascot-pop" />
            <h2 className={cn(overlayTitleClass, 'tw:m-0 tw:leading-none tw:motion-reduce:animate-none')}>Quelle année ?</h2>
            <p className="tw:sr-only" role="status">L’année du morceau est {year}.</p>
            <div className="tw:flex tw:gap-[0.12em] tw:text-[clamp(2rem,min(23vh,17vw),14rem)] tw:font-black tw:leading-none tw:tabular-nums tw:[--year-digit-height:1.24em]" aria-hidden="true">
              {digits.map((digit, index) => (
                <span key={index} className="tw:relative tw:block tw:h-[var(--year-digit-height)] tw:w-[0.93em] tw:overflow-hidden tw:rounded-[0.15em] tw:shadow-[inset_0_0_0_1px_#fbbf2480,0_0.08em_0.25em_rgba(0,0,0,0.45)] tw:bg-linear-to-b tw:from-[#39274e] tw:to-[#191125] tw:text-[#ffdc7f]">
                  <span className="tw:absolute tw:inset-x-0 tw:top-0 tw:[transform:translateY(calc(var(--year-digit-height)_-_100%))] tw:motion-safe:animate-year-digit" style={{ animationDuration: `${ROLL_MS + index * ROLL_STAGGER_MS}ms` }}>
                    {Array.from({ length: REEL_LENGTH }, (_, step) => (
                      <span key={step} className="tw:grid tw:h-[var(--year-digit-height)] tw:place-items-center">
                        {(digit + step + REEL_START_OFFSET) % 10}
                      </span>
                    ))}
                  </span>
                </span>
              ))}
            </div>
            <p
              className="tw:m-0 tw:text-[clamp(1rem,min(4.5vh,5vw),2.75rem)] tw:leading-tight tw:font-bold tw:motion-safe:animate-lyrics-in"
              style={{ animationDelay: `${ROLL_MS + (digits.length - 1) * ROLL_STAGGER_MS}ms` }}
            >
              {summary}
            </p>
          </div>
        </section>
      ) : null}
    </FadeOut>
  );
}

export default YearRevealOverlay;
