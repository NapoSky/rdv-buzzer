import React from 'react';
import Button from '../../ui/Button';
import { inputClass } from '../../ui/Field';
import { cn } from '../../ui/cn';
import { whoFamilies } from '../../../utils/whoFamilies';
import { useRoundSeconds } from '../../shared/RoundClock';
import type { RoomOptions, WhoRound } from '../../../types/game';

type Setting = 'whoRounds' | 'whoPickSeconds' | 'whoAnswerSeconds' | 'whoNextSeconds';
interface Props {
  round: WhoRound;
  options: RoomOptions;
  onNext: () => void;
  onThemes: () => void;
  onSettings: (settings: Pick<RoomOptions, Setting | 'whoFamily'>) => void;
}

const MIN_PICKS = 2;
// Les limites sont vérifiées par le serveur
const SETTINGS: Record<Setting, { label: string; initial: number; step: number; unit: string }> = {
  whoRounds: { label: 'Manches', initial: 3, step: 1, unit: '' },
  whoPickSeconds: { label: 'Choix', initial: 60, step: 15, unit: ' s' },
  whoAnswerSeconds: { label: 'Réponse', initial: 30, step: 5, unit: ' s' },
  whoNextSeconds: { label: 'Suite', initial: 15, step: 5, unit: ' s' },
};
const settingButton = 'tw:min-h-9 tw:min-w-7 tw:shrink-0 tw:px-1';

/** Conduite de « Qui a mis ça ? ». L'admin n'en sait pas plus que les autres, pour pouvoir jouer lui aussi. */
const WhoRoundBar = ({ round, options, onNext, onThemes, onSettings }: Props) => {
  const { phase, ready, expected, notice, number, total, answered, answer } = round;
  const seconds = Math.ceil(useRoundSeconds(round) ?? 0);
  const left = round.remainingMs === undefined ? '' : ` · ${seconds} s`;
  const lastTrack = number >= total;
  const heading = `🕵️ Manche ${round.round}/${round.rounds}`;
  const status = {
    lobby: '🕵️ Démarre quand tout le monde est là',
    picking: `${heading}${left} · ${ready.length}/${expected ?? '?'} prêts`,
    guessing: `${heading} · Morceau ${number}/${total}${left} · ${answered} réponse${answered > 1 ? 's' : ''}`,
    revealed: `${heading} · Morceau ${number}/${total} · ${answer?.who}, « ${answer?.theme} »${left && `${left} avant la suite`}`,
    finished: '🕵️ Partie terminée',
  }[phase];
  const next = {
    lobby: 'Démarrer',
    picking: 'Lancer',
    guessing: 'Révéler',
    revealed: !lastTrack ? 'Suivant' : round.round < round.rounds ? 'Manche suivante' : 'Résultat final',
    finished: 'Nouvelle partie',
  }[phase];

  return (
    <div className="tw:mb-2 tw:flex tw:shrink-0 tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:rounded-xl tw:bg-brand/10 tw:px-3 tw:py-2 tw:text-[0.9rem]" role="status">
      <span className="tw:min-w-0 tw:wrap-anywhere">
        {status}
        {phase === 'picking' && ready.length > 0 && (
          <>
            <span className="tw:max-[481px]:hidden"> : </span>
            <span className="tw:max-[481px]:block tw:max-[481px]:max-h-[2.8em] tw:max-[481px]:overflow-y-auto tw:max-[481px]:leading-snug" tabIndex={0}>
              {ready.join(', ')}
            </span>
          </>
        )}
        {notice && <b className="tw:block">⚠️ {notice}</b>}
      </span>
      <div className="tw:grid tw:w-full tw:grid-cols-2 tw:gap-1.5 tw:min-[482px]:flex tw:min-[482px]:w-auto tw:min-[482px]:flex-wrap" role="group" aria-label="Réglages de la partie">
        {(Object.keys(SETTINGS) as Setting[]).map(name => {
          const { label, initial, step, unit } = SETTINGS[name];
          const value = options[name] ?? initial;
          const reachedCurrentRound = name === 'whoRounds' && phase !== 'finished' && value <= round.round;
          return (
            <div key={name} className="tw:flex tw:min-w-0 tw:items-center tw:justify-between tw:gap-0.5 tw:rounded-lg tw:bg-[rgba(255,255,255,0.65)] tw:dark:bg-[rgba(255,255,255,0.06)]" role="group" aria-label={label}>
              <Button size="sm" variant="ghost" className={settingButton} aria-label={`${label} : moins`} disabled={reachedCurrentRound} onClick={() => onSettings({ [name]: value - step })}>−</Button>
              <span className="tw:min-w-0 tw:text-center tw:text-xs tw:leading-tight tw:font-semibold tw:tabular-nums">{label} : <span className="tw:whitespace-nowrap">{value}{unit}</span></span>
              <Button size="sm" variant="ghost" className={settingButton} aria-label={`${label} : plus`} onClick={() => onSettings({ [name]: value + step })}>+</Button>
            </div>
          );
        })}
      </div>
      <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
        {phase !== 'guessing' && (
          <select
            aria-label="Famille de thèmes"
            title="Compte à partir du prochain tirage"
            className={cn(inputClass, 'tw:w-auto tw:px-2 tw:py-1 tw:text-[0.9rem]')}
            value={options.whoFamily ?? 'standard'}
            onChange={({ target }) => onSettings({ whoFamily: target.value as RoomOptions['whoFamily'] })}
          >
            {Object.entries(whoFamilies).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        )}
        {(phase === 'picking' || (phase === 'revealed' && !lastTrack)) && (
          <Button size="sm" variant="secondary" onClick={onThemes} title="Recommence la manche : les morceaux déjà choisis sont oubliés">Autres thèmes</Button>
        )}
        <Button size="sm" disabled={phase === 'picking' && ready.length < MIN_PICKS} onClick={onNext}>{next}</Button>
      </div>
    </div>
  );
};

export default WhoRoundBar;
