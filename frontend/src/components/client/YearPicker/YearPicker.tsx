import React, { useEffect, useRef, useState } from 'react';
import Button from '../../ui/Button';
import RoundClock from '../../shared/RoundClock';
import type { YearRound } from '../../../types/game';

const FIRST_YEAR = 1940;
const LAST_YEAR = new Date().getFullYear();
// Un seul envoi quand le curseur s'arrête
const SEND_DELAY_MS = 200;

interface Props {
  round: YearRound | null;
  pseudo: string;
  onAnswer: (year: number, done: (confirmed: boolean) => void) => void;
}

/** Remplace le buzzer pendant « Quelle année ? ». Chaque choix est envoyé seul, et reste modifiable jusqu'à la fin. */
const YearPicker = ({ round, pseudo, onAnswer }: Props) => {
  const [choice, setChoice] = useState<{ year: number; confirmed?: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const request = useRef(0);
  const shown = choice?.year ?? round?.mine ?? round?.startYear ?? FIRST_YEAR;
  const confirmed = choice ? choice.confirmed : round?.mine !== undefined;
  const pending = choice !== null && confirmed === undefined;
  const playing = round?.phase === 'playing';
  const mine = round?.results?.find(result => result.pseudo === pseudo);
  // Vert : l'année exacte ; ambre : encore des points ; rouge : aucun
  const verdict = mine && mine.year === round?.year ? 'tw:text-success'
    : mine?.points ? 'tw:text-[#d97706] tw:dark:text-[#fbbf24]'
    : 'tw:text-danger';

  useEffect(() => () => clearTimeout(timer.current), []);

  const choose = (year: number, delay = 0) => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const sent = ++request.current;
    setChoice({ year });

    const send = () => {
      timer.current = undefined;
      onAnswer(year, confirmed => {
        if (sent === request.current) setChoice({ year, confirmed });
      });
    };

    if (delay) timer.current = setTimeout(send, delay);
    else send();
  };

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
          <p className="tw:m-0 tw:text-[4.5rem] tw:leading-none tw:font-black tw:tabular-nums tw:compact:text-[3rem]">{playing ? shown : '—'}</p>
          <div className="tw:flex tw:w-full tw:items-center tw:gap-2">
            <Button variant="secondary" size="lg" aria-label="Une année plus tôt" disabled={!playing || shown === FIRST_YEAR} onClick={() => choose(shown - 1)}>−</Button>
            <input
              type="range"
              className="tw:h-11 tw:min-w-0 tw:flex-1 tw:touch-none tw:accent-brand"
              aria-label="Année de sortie"
              min={FIRST_YEAR}
              max={LAST_YEAR}
              value={shown}
              disabled={!playing}
              onChange={event => choose(Number(event.target.value), SEND_DELAY_MS)}
              onPointerUp={event => {
                if (playing && timer.current !== undefined) choose(event.currentTarget.valueAsNumber);
              }}
            />
            <Button variant="secondary" size="lg" aria-label="Une année plus tard" disabled={!playing || shown === LAST_YEAR} onClick={() => choose(shown + 1)}>+</Button>
          </div>
          <div className="tw:flex tw:min-h-8 tw:items-center tw:justify-center" aria-live="polite">
            {playing && <span className="tw:text-sm">
              {confirmed ? `Réponse enregistrée · ${shown}`
                : pending ? 'Envoi…'
                  : choice ? 'Réponse non enregistrée'
                    : 'L’année affichée compte au gong'}
            </span>}
          </div>
        </>
      )}
    </div>
  );
};

export default YearPicker;
