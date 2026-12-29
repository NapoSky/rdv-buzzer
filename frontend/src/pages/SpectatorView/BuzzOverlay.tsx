import React, { useEffect, useState } from 'react';
import type { Track } from '../../types/game';
import { brandAssets } from '../../config/brand';
import './BuzzOverlay.css';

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

function Confetti() {
  const [pieces] = useState(() => Array.from({ length: 80 }, (_, index) => ({
    left: `${Math.random() * 100}%`,
    background: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
    animationDelay: `${Math.random() * 0.5}s`,
    animationDuration: `${1.4 + Math.random()}s`
  })));

  return (
    <div className="buzz-confetti">
      {pieces.map((style, index) => <span key={index} style={style} />)}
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

  return <div className="buzz-overlay-timer">⏱ {seconds.toFixed(1)} s</div>;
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

  const mascot = (
    <div className="buzz-overlay-mascot">
      <span className="buzz-ring" />
      <span className="buzz-ring" />
      <img src={brandAssets.logo} alt="" />
    </div>
  );

  return (
    // La clé relance les animations à chaque nouveau buzz ou verdict
    <div
      className={`buzz-overlay ${state} ${verdict?.final ? 'final' : ''} ${answer ? 'answered' : ''}`}
      key={verdict ? verdict.id : pseudo}
    >
      {state === 'right' && <Confetti />}
      <div className="buzz-overlay-content">
        {answer?.artworkUrl ? (
          <div className="buzz-overlay-media">
            {mascot}
            <img
              className="buzz-overlay-artwork"
              src={answer.artworkUrl}
              alt="Jaquette du morceau"
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            />
          </div>
        ) : mascot}
        <div className="buzz-overlay-title">{heading}</div>
        {pseudo && <div className="buzz-overlay-pseudo">{pseudo}</div>}
        {answer ? (
          <>
            {answer.artist && <div className="buzz-overlay-answer">{answer.artist}</div>}
            {answer.title && <div className="buzz-overlay-answer title">{answer.title}</div>}
            {details && <div className="buzz-overlay-rank">{details}</div>}
          </>
        ) : (
          <>
            {points && <div className="buzz-overlay-points">{points}</div>}
            {standing && <div className="buzz-overlay-rank">{standing}</div>}
          </>
        )}
        {!verdict && <BuzzTimer />}
      </div>
    </div>
  );
}

export default BuzzOverlay;
