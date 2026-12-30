import React, { useEffect, useState } from 'react';
import type { Track } from '../../types/game';
import { cn } from '../../components/ui/cn';
import { Mascot, overlayClass, overlayContentClass, overlayTitleClass } from './overlayParts';

// `answer` est figé au jugement et ne contient que ce qui a été trouvé :
// l'écran ne peut montrer ni le reste, ni la solution du morceau suivant
export type BuzzVerdict = {
  id: number;
  pseudo: string;
  judgment: string;
  points: number;
  final: boolean;
  answer: Pick<Track, 'artist' | 'title' | 'artworkUrl'> | null;
};

const VERDICT_LABELS: Record<string, string> = {
  incorrect: 'Raté !',
  correct_artist: 'Artiste trouvé !',
  good_artist: 'Artiste trouvé !',
  correct_title: 'Titre trouvé !',
  good_title: 'Titre trouvé !',
  correct_both: 'Doublé !',
  all_good: 'Doublé !'
};

const CONFETTI_COLORS = ['#ffc107', '#e83e8c', '#4dabf7', '#51cf66', '#ffffff'];

const STATES = {
  pending: {
    background: 'tw:bg-[radial-gradient(circle_at_center,#ff9800,#6f2d14)]',
    image: 'tw:animate-mascot-wiggle',
    rings: ['tw:animate-ring', 'tw:animate-ring-late'] as [string, string],
  },
  right: {
    background: 'tw:bg-[radial-gradient(circle_at_center,#2fbe5a,#0a4628)]',
    image: 'tw:animate-mascot-jump',
    rings: undefined,
  },
  wrong: {
    background: 'tw:bg-[radial-gradient(circle_at_center,#e13746,#500a19)]',
    image: 'tw:animate-mascot-sulk',
    rings: undefined,
  },
  reveal: {
    background: 'tw:bg-[radial-gradient(circle_at_center,#2a7fd6,#0b2545)]',
    image: 'tw:animate-mascot-wiggle',
    rings: undefined,
  },
};

const rankClass = 'tw:text-[clamp(1.1rem,3.5vh,2.5rem)] tw:font-bold tw:tabular-nums tw:opacity-90';

function Confetti({ loop }: { loop: boolean }) {
  const [pieces] = useState(() => Array.from({ length: 80 }, (_, index) => ({
    left: `${Math.random() * 100}%`,
    background: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
    animationDelay: `${Math.random() * 0.5}s`,
    animationDuration: `${1.4 + Math.random()}s`
  })));

  return (
    <div>
      {pieces.map((style, index) => (
        <span key={index} className={cn('tw:absolute tw:top-[-5vh] tw:h-[1.6rem] tw:w-[0.9rem]', loop ? 'tw:animate-confetti-loop' : 'tw:animate-confetti')} style={style} />
      ))}
    </div>
  );
}

function BuzzTimer() {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const start = Date.now();
    const interval = setInterval(() => setSeconds((Date.now() - start) / 1000), 100);
    return () => clearInterval(interval);
  }, []);

  return <div className={rankClass}>⏱ {seconds.toFixed(1)} s</div>;
}

type BuzzOverlayProps = {
  buzzedBy: string;
  verdict: BuzzVerdict | null;
  rank: number;
  score?: number;
};

function BuzzOverlay({ buzzedBy, verdict, rank, score }: BuzzOverlayProps) {
  if (!verdict && !buzzedBy) return null;
  const pseudo = verdict ? verdict.pseudo : buzzedBy;

  const state = !verdict ? 'pending'
    : verdict.judgment === 'incorrect' ? 'wrong'
    : verdict.judgment === 'reveal' ? 'reveal'
    : 'right';
  const answer = verdict?.answer;
  const points = verdict && verdict.points !== 0 ? `${verdict.points > 0 ? '+' : ''}${verdict.points}` : '';
  const standing = pseudo && rank > 0 ? `${rank}${rank === 1 ? 'er' : 'e'} · ${score} pts` : '';
  const details = [points, standing].filter(Boolean).join(' · ');
  let heading = 'BUZZ !';
  if (state === 'reveal') heading = verdict.final ? 'La réponse était…' : 'Cadeau !';
  else if (verdict) heading = VERDICT_LABELS[verdict.judgment] || 'Bonne réponse !';

  const { background, image, rings } = STATES[state];
  const final = Boolean(verdict?.final);

  const mascot = (
    <Mascot
      // Sur écran étroit, le logo et la jaquette doivent tenir côte à côte
      className={final ? 'tw:h-[32vh] tw:spec-md:h-[min(32vh,42vw)]' : 'tw:h-[30vh]'}
      imageClass={image}
      rings={rings}
    />
  );

  return (
    // La clé relance les animations à chaque nouveau buzz ou verdict
    <div
      className={cn(overlayClass, 'tw:z-[1100]', background)}
      key={verdict ? verdict.id : pseudo}
    >
      {state === 'right' && <Confetti loop={final} />}
      <div className={cn(overlayContentClass, state === 'wrong' && 'tw:animate-buzz-shake')}>
        {answer?.artworkUrl ? (
          <div className="tw:flex tw:items-center tw:justify-center tw:gap-[5vw]">
            {mascot}
            <img
              className="tw:size-[32vh] tw:rounded-[20px] tw:border-[6px] tw:border-solid tw:border-white tw:object-cover tw:shadow-[0_16px_40px_rgba(0,0,0,0.45)] tw:animate-pop-artwork tw:spec-md:size-[min(32vh,42vw)]"
              src={answer.artworkUrl}
              alt="Jaquette du morceau"
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            />
          </div>
        ) : mascot}
        <div className={overlayTitleClass}>{heading}</div>
        {pseudo && (
          // L'étiquette désigne le joueur : sans elle, son pseudo se confond avec le nom de l'artiste
          <div
            className={cn('tw:mb-[1vh] tw:box-border tw:max-w-full tw:rounded-[0.45em] tw:bg-[rgba(0,0,0,0.38)] tw:px-[0.4em] tw:py-[0.08em] tw:font-black tw:leading-[1.05] tw:shadow-[inset_0_0_0_3px_rgba(255,255,255,0.35)] tw:wrap-anywhere tw:animate-slam-pseudo', answer
              ? 'tw:text-[clamp(2rem,8vh,6rem)] tw:spec-md:text-[clamp(1.75rem,min(8vh,10vw),6rem)]'
              : 'tw:text-[clamp(2.5rem,12vh,10rem)] tw:spec-md:text-[clamp(2rem,min(12vh,13vw),10rem)]')}
          >
            {pseudo}
          </div>
        )}
        {answer ? (
          <>
            {answer.artist && <div className="tw:text-[clamp(1.8rem,7vh,5rem)] tw:font-black tw:leading-[1.1] tw:wrap-anywhere tw:animate-slam-artist">{answer.artist}</div>}
            {answer.title && <div className="tw:text-[clamp(1.5rem,5.5vh,4rem)] tw:font-black tw:leading-[1.1] tw:text-[#ffe066] tw:wrap-anywhere tw:animate-slam-title">{answer.title}</div>}
            {details && <div className={rankClass}>{details}</div>}
          </>
        ) : (
          <>
            {points && <div className="tw:text-[clamp(2.5rem,10vh,8rem)] tw:font-black tw:leading-none tw:text-[#ffe066] tw:animate-pop-points">{points}</div>}
            {standing && <div className={rankClass}>{standing}</div>}
          </>
        )}
        {!verdict && <BuzzTimer />}
      </div>
    </div>
  );
}

export default BuzzOverlay;
