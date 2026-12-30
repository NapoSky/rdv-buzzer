import React from 'react';
import type { LyricsRound } from '../../types/game';

/** La ligne chantée juste avant la coupure, puis un trou par mot à trouver. */
const LyricsGap = ({ round }: { round: LyricsRound }) => (
  <>
    <p className="tw:m-0 tw:max-w-full tw:wrap-anywhere tw:opacity-75">{round.before}</p>
    <p
      className="tw:m-0 tw:mt-[0.3em] tw:flex tw:max-w-full tw:flex-wrap tw:justify-center tw:gap-x-[0.5em]"
      role="img"
      aria-label={`${round.words} mots à trouver`}
    >
      {/* Trous de même largeur : la longueur des mots n'est pas un indice */}
      {Array.from({ length: round.words ?? 0 }, (_, index) => (
        <span key={index} className="tw:inline-block tw:h-[1.1em] tw:w-[1.8em] tw:border-0 tw:border-b-[0.12em] tw:border-solid tw:border-current" />
      ))}
    </p>
  </>
);

export default LyricsGap;
