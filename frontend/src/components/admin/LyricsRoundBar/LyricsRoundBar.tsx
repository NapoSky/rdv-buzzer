import React from 'react';
import Button from '../../ui/Button';
import { useRoundSeconds } from '../../shared/RoundClock';
import type { LyricsRound } from '../../../types/game';

const LEAD_STEP_MS = 100;

const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

interface Props {
  round: LyricsRound | null;
  paused: boolean;
  disabled: boolean;
  autoNext: boolean;
  onAutoNextChange: (enabled: boolean) => void;
  onReveal: () => void;
  onPassage: (direction: 'previous' | 'next') => void;
  onNext: () => void;
  onStay: () => void;
  onLeadChange: (leadMs: number) => void;
}

/** Suivi de la manche « Finis les paroles », avec la réponse que seul l'admin voit. */
const LyricsRoundBar = ({ round, paused, disabled, autoNext, onAutoNextChange, onReveal, onPassage, onNext, onStay, onLeadChange }: Props) => {
  const phase = round?.phase ?? 'loading';
  const leadMs = round?.leadMs ?? 0;
  const ready = phase === 'choose' || phase === 'playing' || phase === 'cut';
  const seconds = useRoundSeconds(round);
  const left = seconds === null ? '' : `${Math.ceil(seconds)} s`;

  return (
    <div className="tw:mb-2 tw:flex tw:shrink-0 tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:rounded-xl tw:bg-brand/10 tw:px-3 tw:py-2 tw:text-[0.9rem]" role="status">
      {phase === 'revealed' && (
        <>
          <span>{left ? `🎤 Morceau suivant dans ${left}` : `🎤 Réponse dévoilée${round?.again ? ' · un autre trou arrive' : ''}`}</span>
          <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
            <label className="tw:flex tw:items-center tw:gap-1.5">
              <input type="checkbox" className="tw:size-4 tw:accent-brand" checked={autoNext} onChange={e => onAutoNextChange(e.target.checked)} />
              Enchaîner si trouvé
            </label>
            {left && <Button size="sm" variant="secondary" onClick={onStay}>Rester</Button>}
            <Button size="sm" onClick={onNext}>Suivant</Button>
          </div>
        </>
      )}
      {phase === 'skip' && (
        <>
          <span>🎤 Aucun passage trouvé automatiquement. Morceau suivant…</span>
          <Button size="sm" onClick={onNext}>Suivant</Button>
        </>
      )}
      {phase === 'listening' && (
        <span>{paused ? '🎤 Jeu en pause. La musique continue.' : '🎤 En attente du prochain passage…'}</span>
      )}
      {!ready && phase !== 'revealed' && phase !== 'skip' && phase !== 'listening' && (
        <span>{phase === 'loading'
          ? '🎤 Recherche des paroles…'
          : '🎤 Pas de paroles synchronisées : morceau joué en manche Standard'}
        </span>
      )}
      {ready && (
        <>
          <span className="tw:min-w-0 tw:flex-[1_1_14rem] tw:wrap-anywhere">
            {phase === 'choose'
              ? '🎤 Aucun passage trouvé automatiquement. Choisissez un passage'
              : <>{phase === 'cut' ? `🎤 ${left} · Réponse` : `🎤 Coupure à ${clock(round!.cutAtMs ?? 0)}`} : <b>« {round!.answer} »</b></>}
          </span>
          <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
            <Button size="sm" variant="secondary" disabled={disabled || !round!.hasPrevious} onClick={() => onPassage('previous')}>Passage précédent</Button>
            <Button size="sm" variant="secondary" disabled={disabled || !round!.hasNext} onClick={() => onPassage('next')}>Passage suivant</Button>
            {phase === 'cut' && <Button size="sm" disabled={disabled} onClick={onReveal}>Révéler</Button>}
            <span className="tw:inline-flex tw:items-center tw:gap-1 tw:whitespace-nowrap">
              <Button size="sm" variant="ghost" aria-label="Couper plus tard" disabled={leadMs <= 0} onClick={() => onLeadChange(leadMs - LEAD_STEP_MS)}>−</Button>
              <span title="Avance de la coupure sur la ligne à deviner">avance {(leadMs / 1000).toFixed(1).replace('.', ',')} s</span>
              <Button size="sm" variant="ghost" aria-label="Couper plus tôt" onClick={() => onLeadChange(leadMs + LEAD_STEP_MS)}>+</Button>
            </span>
          </div>
        </>
      )}
    </div>
  );
};

export default LyricsRoundBar;
