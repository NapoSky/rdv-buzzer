import React from 'react';
import Button from '../../ui/Button';
import { useRoundSeconds } from '../../shared/RoundClock';
import type { WhoRound } from '../../../types/game';

interface Props {
  round: WhoRound;
  onNext: () => void;
  onThemes: () => void;
  pickSeconds: number;
  onPickSeconds: (seconds: number) => void;
}

const MIN_PICKS = 2;
const STEP_S = 15;

/** Conduite de « Qui a mis ça ? ». L'admin n'en sait pas plus que les autres, pour pouvoir jouer lui aussi. */
const WhoRoundBar = ({ round, onNext, onThemes, pickSeconds, onPickSeconds }: Props) => {
  const { phase, ready, expected, notice, number, total, answered, answer } = round;
  const seconds = Math.ceil(useRoundSeconds(round) ?? 0);
  const last = number >= total;
  const status = {
    lobby: '🕵️ Démarre quand tout le monde est là',
    picking: `🕵️ ${round.remainingMs === undefined ? '' : `${seconds} s · `}${ready.length}/${expected ?? '?'} prêts${ready.length ? ` : ${ready.join(', ')}` : ''}`,
    guessing: `🕵️ Morceau ${number}/${total} · ${seconds} s · ${answered} réponse${answered > 1 ? 's' : ''}`,
    revealed: `🕵️ Morceau ${number}/${total} · ${answer?.who}, « ${answer?.theme} »`,
  }[phase];

  return (
    <div className="tw:mb-2 tw:flex tw:shrink-0 tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:rounded-xl tw:bg-brand/10 tw:px-3 tw:py-2 tw:text-[0.9rem]" role="status">
      <span className="tw:min-w-0 tw:wrap-anywhere">{status}{notice && <b className="tw:block">⚠️ {notice}</b>}</span>
      <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
        {phase !== 'guessing' && (
          <div className="tw:flex tw:items-center tw:gap-1" role="group" aria-label="Temps pour choisir un morceau">
            <Button size="sm" variant="ghost" aria-label="Moins de temps pour choisir" onClick={() => onPickSeconds(pickSeconds - STEP_S)}>−</Button>
            <span className="tw:whitespace-nowrap tw:tabular-nums">choix : {pickSeconds} s</span>
            <Button size="sm" variant="ghost" aria-label="Plus de temps pour choisir" onClick={() => onPickSeconds(pickSeconds + STEP_S)}>+</Button>
          </div>
        )}
        {(phase === 'picking' || (phase === 'revealed' && !last)) && (
          <Button size="sm" variant="secondary" onClick={onThemes} title="Les morceaux déjà choisis sont oubliés">Autres thèmes</Button>
        )}
        <Button size="sm" disabled={phase === 'picking' && ready.length < MIN_PICKS} onClick={onNext}>
          {phase === 'lobby' ? 'Démarrer' : phase === 'picking' ? 'Lancer' : phase === 'guessing' ? 'Révéler' : last ? 'Nouvelle partie' : 'Suivant'}
        </Button>
      </div>
    </div>
  );
};

export default WhoRoundBar;
