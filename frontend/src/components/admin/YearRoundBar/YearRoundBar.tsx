import React from 'react';
import Button, { buttonClass } from '../../ui/Button';
import { Input } from '../../ui/Field';
import { useRoundSeconds } from '../../shared/RoundClock';
import { resolveWikipedia, wikipediaLookup } from '../../../services/music/wikipedia';
import type { Track, YearRound } from '../../../types/game';

interface Props {
  round: YearRound | null;
  track: Track;
  autoNext: boolean;
  onAutoNextChange: (enabled: boolean) => void;
  onYear: (year: number) => void;
  onReveal: () => void;
  onNext: () => void;
  onStay: () => void;
}

/** Suivi de la manche « Quelle année ? », avec l'année que seul l'admin voit et peut corriger. */
const YearRoundBar = ({ round, track, autoNext, onAutoNextChange, onYear, onReveal, onNext, onStay }: Props) => {
  const phase = round?.phase ?? 'loading';
  const seconds = useRoundSeconds(round);
  const countingNext = autoNext && seconds !== null;
  const wiki = wikipediaLookup(track);
  const sources = round?.yearSources;
  const status = {
    loading: '📅 Recherche de l’année…',
    unavailable: '📅 Année introuvable : manche Standard, ou saisissez-la',
    playing: `📅 ${Math.ceil(seconds ?? 0)} s`,
    revealed: countingNext
      ? `📅 Suivant dans ${Math.ceil(seconds)} s${round?.running ? '' : ' · en pause'}`
      : '📅 Année dévoilée',
  }[phase];

  const openWikipedia = async (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!wiki?.artist || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    // Ouvrir pendant le clic pour garder le nouvel onglet même si la recherche prend du temps.
    const tab = window.open('about:blank', '_blank');
    if (!tab) return;
    event.preventDefault();
    tab.opener = null;
    const referrer = tab.document.createElement('meta');
    referrer.name = 'referrer';
    referrer.content = 'no-referrer';
    tab.document.head.append(referrer);
    tab.document.title = 'Wikipédia';
    tab.document.body.textContent = 'Recherche sur Wikipédia…';

    const url = await resolveWikipedia(wiki);
    if (!tab.closed) tab.location.replace(url);
  };

  return (
    <div className="tw:mb-2 tw:flex tw:shrink-0 tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:rounded-xl tw:bg-brand/10 tw:px-3 tw:py-2 tw:text-[0.9rem]" role="status">
      <span className="tw:flex tw:flex-wrap tw:items-center tw:gap-x-2 tw:gap-y-1">
        <span>{status}</span>
        {round?.doubtful && (sources ? (
          <span className="tw:inline-flex tw:flex-wrap tw:items-center tw:gap-x-1.5 tw:rounded-md tw:bg-warning/20 tw:px-2 tw:py-1 tw:text-sm">
            <span>Spotify <b>{sources.spotify}</b></span>
            <span aria-hidden="true">·</span>
            <span>iTunes <b>{sources.itunes}</b></span>
          </span>
        ) : <b>⚠️ à vérifier</b>)}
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
        {wiki && <a className={buttonClass('ghost', 'sm')} href={wiki.searchUrl} onClick={openWikipedia} target="_blank" rel="noopener noreferrer">Wikipédia</a>}
        {phase === 'playing' && <Button size="sm" onClick={onReveal}>Révéler</Button>}
        {phase === 'revealed' && (
          <>
            <label className="tw:flex tw:items-center tw:gap-1.5">
              <input type="checkbox" className="tw:size-4 tw:accent-brand" checked={autoNext} onChange={event => onAutoNextChange(event.target.checked)} />
              Enchaîner automatiquement
            </label>
            {countingNext && <Button size="sm" variant="secondary" onClick={onStay}>Rester</Button>}
            <Button size="sm" onClick={onNext}>Suivant</Button>
          </>
        )}
      </div>
    </div>
  );
};

export default YearRoundBar;
