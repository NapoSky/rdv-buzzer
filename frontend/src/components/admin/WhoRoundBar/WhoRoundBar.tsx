import React from 'react';
import Button from '../../ui/Button';
import { useRoundSeconds } from '../../shared/RoundClock';
import type { WhoRound } from '../../../types/game';

interface Props {
  round: WhoRound;
  onNext: () => void;
  onThemes: () => void;
}

const MIN_PICKS = 2;

/** Conduite de « Qui a mis ça ? ». L'admin n'en sait pas plus que les autres, pour pouvoir jouer lui aussi. */
const WhoRoundBar = ({ round, onNext, onThemes }: Props) => {
  const { phase, ready, expected, notice, number, total, answered, answer } = round;
  const seconds = Math.ceil(useRoundSeconds(round) ?? 0);
  const last = number >= total;
  const status = {
    lobby: '🕵️ Démarre quand tout le monde est là : chacun aura une minute pour choisir',
    picking: `🕵️ ${round.remainingMs === undefined ? '' : `${seconds} s · `}${ready.length}/${expected ?? '?'} prêts${ready.length ? ` : ${ready.join(', ')}` : ''}`,
    guessing: `🕵️ Morceau ${number}/${total} · ${seconds} s · ${answered} réponse${answered > 1 ? 's' : ''}`,
    revealed: `🕵️ Morceau ${number}/${total} · ${answer?.who}, « ${answer?.theme} »`,
  }[phase];

  return (
    <div className="tw:mb-2 tw:flex tw:shrink-0 tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:rounded-xl tw:bg-brand/10 tw:px-3 tw:py-2 tw:text-[0.9rem]" role="status">
      <span className="tw:min-w-0 tw:wrap-anywhere">{status}{notice && <b className="tw:block">⚠️ {notice}</b>}</span>
      <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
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
