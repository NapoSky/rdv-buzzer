import React from 'react';
import Button, { buttonClass } from '../../ui/Button';
import { Input } from '../../ui/Field';
import { useRoundSeconds } from '../../shared/RoundClock';
import type { Track, YearRound } from '../../../types/game';

interface Props {
  round: YearRound | null;
  track: Track;
  onYear: (year: number) => void;
  onReveal: () => void;
  onNext: () => void;
}

// Sans « - Remastered 2011 » ni « (feat. …) », qui égarent la recherche
const wikipediaUrl = ({ title = '', artist = '' }: Track) => {
  const search = `${title.replace(/\s+-\s.*$|\s*[([].*$/g, '') || title} ${artist.split(',')[0]}`;
  return `https://fr.wikipedia.org/w/index.php?${new URLSearchParams({ search })}`;
};

/** Suivi de la manche « Quelle année ? », avec l'année que seul l'admin voit et peut corriger. */
const YearRoundBar = ({ round, track, onYear, onReveal, onNext }: Props) => {
  const phase = round?.phase ?? 'loading';
  const seconds = Math.ceil(useRoundSeconds(round) ?? 0);
  const answers = `${round?.answered ?? 0} réponse${(round?.answered ?? 0) > 1 ? 's' : ''}`;
  const status = {
    loading: '📅 Recherche de l’année…',
    unavailable: '📅 Année introuvable : manche Standard, ou saisissez-la',
    playing: `📅 ${seconds} s · ${answers}`,
    revealed: `📅 Année dévoilée · ${answers}`,
  }[phase];

  return (
    <div className="tw:mb-2 tw:flex tw:shrink-0 tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:rounded-xl tw:bg-brand/10 tw:px-3 tw:py-2 tw:text-[0.9rem]" role="status">
      <span>
        {status}
        {round?.doubtful && <b className="tw:ml-2">⚠️ à vérifier</b>}
      </span>
      <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
        {/* La clé reprend l'année du serveur dès qu'elle change */}
        <form
          key={round?.year}
          className="tw:flex tw:items-center tw:gap-1"
          onSubmit={(event) => {
            event.preventDefault();
            onYear(Number(new FormData(event.currentTarget).get('year')));
          }}
        >
          <Input type="number" name="year" aria-label="Année du morceau" className="tw:w-22! tw:py-1!" defaultValue={round?.year} required />
          <Button type="submit" size="sm" variant="secondary">{round?.year ? 'Corriger' : 'Valider'}</Button>
        </form>
        <a className={buttonClass('ghost', 'sm')} href={wikipediaUrl(track)} target="_blank" rel="noreferrer">Wikipédia</a>
        {phase === 'playing' && <Button size="sm" onClick={onReveal}>Révéler</Button>}
        {phase === 'revealed' && <Button size="sm" onClick={onNext}>Suivant</Button>}
      </div>
    </div>
  );
};

export default YearRoundBar;
