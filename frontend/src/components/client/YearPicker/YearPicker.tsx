import React, { useEffect, useEffectEvent, useState } from 'react';
import Button from '../../ui/Button';
import RoundClock from '../../shared/RoundClock';
import type { YearRound } from '../../../types/game';

const FIRST_YEAR = 1940;
const LAST_YEAR = new Date().getFullYear();
// Compte comme réponse même sans y toucher : le serveur applique la même année
const START_YEAR = 1990;
// Un seul envoi quand le curseur s'arrête
const SEND_DELAY_MS = 200;

interface Props {
  round: YearRound | null;
  pseudo: string;
  onAnswer: (year: number) => void;
}

/** Remplace le buzzer pendant « Quelle année ? ». Chaque choix est envoyé seul, et reste modifiable jusqu'à la fin. */
const YearPicker = ({ round, pseudo, onAnswer }: Props) => {
  const [year, setYear] = useState<number | null>(null);
  // Après un rechargement de la page, le serveur rappelle la réponse déjà donnée
  const shown = year ?? round?.mine ?? START_YEAR;
  const playing = round?.phase === 'playing';
  const mine = round?.results?.find(result => result.pseudo === pseudo);
  // Vert : l'année exacte ; ambre : encore des points ; rouge : aucun
  const verdict = mine && mine.year === round?.year ? 'tw:text-success'
    : mine?.points ? 'tw:text-[#d97706] tw:dark:text-[#fbbf24]'
    : 'tw:text-danger';

  const send = useEffectEvent(onAnswer);
  useEffect(() => {
    if (year === null) return;
    const timeout = setTimeout(() => send(year), SEND_DELAY_MS);
    return () => clearTimeout(timeout);
  }, [year]);

  const move = (step: number) => setYear(Math.min(LAST_YEAR, Math.max(FIRST_YEAR, shown + step)));

  return (
    <div className="tw:mx-auto tw:my-2 tw:box-border tw:flex tw:w-[92%] tw:max-w-[420px] tw:shrink-0 tw:flex-col tw:items-center tw:gap-3 tw:rounded-card tw:bg-white/85 tw:p-4 tw:text-center tw:shadow-card tw:compact:my-1 tw:compact:gap-1.5 tw:compact:p-2.5 tw:dark:bg-[#1b2740] tw:dark:text-ink-dark">
      {round?.phase === 'revealed' ? (
        <>
          <p className="tw:m-0 tw:text-[4.5rem] tw:leading-none tw:font-black tw:tabular-nums tw:text-[#d97706] tw:motion-safe:animate-lyrics-tick tw:dark:text-[#fbbf24]">{round.year}</p>
          <p className={`tw:m-0 tw:text-xl tw:font-bold ${verdict}`}>
            {mine ? `Ta réponse : ${mine.year} · +${mine.points} point${mine.points > 1 ? 's' : ''}` : 'Pas de réponse cette fois'}
          </p>
        </>
      ) : (
        <>
          {round && playing
            ? <RoundClock round={round} className="tw:w-20 tw:compact:w-14" />
            : <p className="tw:m-0 tw:flex tw:h-20 tw:items-center tw:font-semibold tw:compact:h-14">Prépare-toi…</p>}
          <p className="tw:m-0 tw:text-[4.5rem] tw:leading-none tw:font-black tw:tabular-nums tw:compact:text-[3rem]">{shown}</p>
          <div className="tw:flex tw:w-full tw:items-center tw:gap-2">
            <Button variant="secondary" size="lg" aria-label="Une année plus tôt" disabled={!playing} onClick={() => move(-1)}>−</Button>
            <input
              type="range"
              className="tw:h-11 tw:min-w-0 tw:flex-1 tw:touch-none tw:accent-brand"
              aria-label="Année de sortie"
              min={FIRST_YEAR}
              max={LAST_YEAR}
              value={shown}
              disabled={!playing}
              onChange={event => setYear(Number(event.target.value))}
            />
            <Button variant="secondary" size="lg" aria-label="Une année plus tard" disabled={!playing} onClick={() => move(1)}>+</Button>
          </div>
          <p className="tw:m-0 tw:text-[0.9rem] tw:opacity-75">De quelle année est ce morceau ?</p>
        </>
      )}
    </div>
  );
};

export default YearPicker;
