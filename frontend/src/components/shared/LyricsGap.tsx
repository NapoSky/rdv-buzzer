import React from 'react';
import type { LyricsRound } from '../../types/game';

/** Un trou par mot à trouver, tous de même largeur : la longueur des mots n'est pas un indice. */
export const LyricsBlanks = ({ count }: { count: number }) => (
  <span className="tw:flex tw:max-w-full tw:flex-wrap tw:justify-center tw:gap-x-[0.5em]" role="img" aria-label={`${count} mots à trouver`}>
    {Array.from({ length: count }, (_, index) => (
      <span key={index} className="tw:inline-block tw:h-[1.1em] tw:w-[1.8em] tw:border-0 tw:border-b-[0.12em] tw:border-solid tw:border-current" />
    ))}
  </span>
);

/** La ligne chantée juste avant la coupure, puis les trous, ou les mots une fois dévoilés. */
const LyricsGap = ({ round }: { round: LyricsRound }) => (
  <>
    <p className="tw:m-0 tw:mb-[0.3em] tw:max-w-full tw:wrap-anywhere tw:opacity-75">{round.before}</p>
    {round.phase === 'revealed'
      ? <p className="tw:m-0 tw:max-w-full tw:wrap-anywhere tw:text-(--lyrics-answer,#d97706) tw:motion-safe:animate-lyrics-tick tw:dark:text-[#fbbf24]">{round.answer}</p>
      : <LyricsBlanks count={round.words ?? 0} />}
  </>
);

export default LyricsGap;
