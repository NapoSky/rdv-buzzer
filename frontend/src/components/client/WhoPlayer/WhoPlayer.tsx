import React, { useRef, useState } from 'react';
import { CheckIcon } from '@radix-ui/react-icons';
import Button from '../../ui/Button';
import { Input } from '../../ui/Field';
import { cn } from '../../ui/cn';
import RoundClock, { useRoundSeconds } from '../../shared/RoundClock';
import type { FoundTrack, WhoRound } from '../../../types/game';
import TrackLine from './TrackLine';
import TrackSearch, { type Ask } from './TrackSearch';

interface Props { round: WhoRound; ask: Ask }

const cardClass = 'tw:mx-auto tw:box-border tw:flex tw:w-full tw:max-w-[460px] tw:shrink-0 tw:flex-col tw:gap-3 tw:rounded-card tw:bg-white/85 tw:p-4 tw:text-center tw:shadow-card tw:compact:gap-2 tw:compact:p-2.5 tw:dark:bg-[#1b2740] tw:dark:text-ink-dark';
const titleClass = 'tw:m-0 tw:font-bold';
const hintClass = 'tw:m-0 tw:text-[0.85rem] tw:opacity-75';
const INLINE_PLAYERS = 6;

function Choices({ label, values, chosen, columns, compact, onChoose }: { label: string; values: string[]; chosen?: string; columns?: 2 | 3; compact?: boolean; onChoose: (value: string) => void }) {
  return (
    <div role="group" aria-label={label} className={cn(columns ? 'tw:grid tw:gap-2 tw:compact:gap-1' : 'tw:flex tw:flex-wrap tw:justify-center tw:gap-2', columns === 2 && 'tw:grid-cols-2', columns === 3 && 'tw:grid-cols-3')}>
      {values.map(value => (
        <button
          key={value}
          type="button"
          aria-pressed={value === chosen}
          className={cn(
            'tw:min-h-11 tw:max-w-full tw:cursor-pointer tw:rounded-lg tw:border-2 tw:border-solid tw:px-3 tw:py-1.5 tw:text-[0.9rem] tw:leading-[1.2] tw:font-semibold tw:wrap-anywhere tw:touch-manipulation',
            compact && 'tw:phone-short:px-1.5 tw:phone-short:py-1 tw:phone-short:text-[0.78rem] tw:phone-short:leading-[1.1]',
            value === chosen
              ? 'tw:border-brand tw:bg-brand tw:text-white'
              : 'tw:border-brand/30 tw:bg-brand/10 tw:text-inherit',
          )}
          onClick={() => onChoose(value)}
        >
          {value}
        </button>
      ))}
    </div>
  );
}

function Picker({ round, ask }: Props) {
  const seconds = Math.ceil(useRoundSeconds(round) ?? 0);
  const [saved, setSaved] = useState(round.mine?.pick);
  const [theme, setTheme] = useState(saved?.theme);
  const [editing, setEditing] = useState(!saved);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');

  const choose = async (track: FoundTrack) => {
    const { error } = await ask('who_pick', { theme, trackId: track.id });
    if (error) return error;
    setSaved({ theme: theme!, track });
    setSearching(false);
    setEditing(false);
  };

  return (
    <>
      {saved && !editing ? (
        <>
          <p className={titleClass}>✓ C’est noté, garde le secret !</p>
          <TrackLine track={saved.track} />
          <p className="tw:m-0">Thème : <b>{saved.theme}</b></p>
          <p className={hintClass}>{round.ready.length} sur {round.expected ?? round.ready.length} prêts. La musique part quand tout le monde a choisi, ou dans {seconds} s.</p>
          <div className="tw:flex tw:flex-wrap tw:justify-center tw:gap-2">
            <Button variant="secondary" size="sm" onClick={() => setSearching(true)}>Autre morceau</Button>
            <Button variant="secondary" size="sm" onClick={() => { setError(''); setEditing(true); }}>Autre thème</Button>
          </div>
        </>
      ) : (
        <>
          <div className="tw:flex tw:items-center tw:justify-between tw:gap-3">
            <p className={titleClass}>1. Choisis un thème en secret</p>
            <RoundClock round={round} className="tw:w-12" />
          </div>
          <Choices label="Thèmes" values={round.themes} chosen={theme} columns={2} onChoose={setTheme} />
          <p className={titleClass}>2. Trouve un morceau qui colle</p>
          <Button disabled={!theme} onClick={() => setSearching(true)}>{theme ? '🔍 Chercher un morceau' : 'Choisis d’abord un thème'}</Button>
          {/* Le thème a pu changer entre-temps : le morceau gardé le suit */}
          {saved && <Button variant="ghost" onClick={async () => setError(await choose(saved.track) ?? '')}>Garder « {saved.track.title} »</Button>}
          {error && <p className="tw:m-0 tw:font-semibold tw:text-danger" role="alert">{error}</p>}
        </>
      )}
      <TrackSearch open={searching} theme={theme} round={round} ask={ask} onClose={() => setSearching(false)} onChoose={choose} />
    </>
  );
}

const searchable = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr');

function PlayerChoices({ names, chosen, onChoose }: {
  names: string[];
  chosen?: string;
  onChoose: (name: string) => void;
}) {
  const [query, setQuery] = useState('');
  const list = useRef<HTMLUListElement>(null);
  const needle = searchable(query.trim());
  const players = needle ? names.filter(name => searchable(name).includes(needle)) : names;

  const chooseFirst = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (players.length === 1) {
      onChoose(players[0]);
      event.currentTarget.querySelector('input')?.blur();
    }
  };

  return (
    <div role="group" aria-label="Qui a mis ça ?" className="tw:flex tw:min-w-0 tw:flex-col tw:gap-1">
      <form className="tw:shrink-0" onSubmit={chooseFirst}>
        <Input
          type="search"
          className="tw:h-9 tw:py-1 tw:text-sm tw:phone-short:h-8"
          aria-label="Filtrer les joueurs"
          placeholder={`Chercher parmi ${names.length} joueurs`}
          value={query}
          onChange={event => {
            setQuery(event.target.value);
            list.current?.scrollTo(0, 0);
          }}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="search"
        />
      </form>
      {players.length ? (
        <ul ref={list} aria-label="Joueurs proposés" className="tw:m-0 tw:grid tw:max-h-[8.25rem] tw:list-none tw:grid-cols-2 tw:content-start tw:gap-1 tw:overflow-y-auto tw:overscroll-contain tw:rounded-lg tw:p-0 tw:[scrollbar-width:thin] tw:phone-short:max-h-[4.75rem]">
          {players.map(name => (
            <li key={name} className={cn('tw:min-w-0', name.length > 22 && 'tw:col-span-2')}>
              <Button
                variant={name === chosen ? 'primary' : 'ghost'}
                size="sm"
                aria-pressed={name === chosen}
                className={cn('tw:min-h-10 tw:w-full tw:justify-start! tw:gap-1 tw:px-2 tw:py-1 tw:text-left tw:phone-short:min-h-9 tw:phone-short:text-[0.8rem]', name !== chosen && 'tw:bg-brand/10')}
                onClick={() => onChoose(name)}
              >
                <span className="tw:min-w-0 tw:wrap-anywhere">{name}</span>
                {name === chosen && <CheckIcon aria-hidden="true" className="tw:ml-auto tw:size-4 tw:shrink-0" />}
              </Button>
            </li>
          ))}
        </ul>
      ) : <p className="tw:m-0 tw:rounded-lg tw:bg-brand/10 tw:px-2 tw:py-1.5 tw:text-sm" role="status">Aucun pseudo trouvé.</p>}
    </div>
  );
}

function Guesser({ round, ask }: Props) {
  const [guess, setGuess] = useState(round.mine?.guess ?? {});
  const [error, setError] = useState('');
  const candidates = round.candidates ?? round.ready;
  const send = async (part: { who?: string; theme?: string }) => {
    setGuess(previous => ({ ...previous, ...part }));
    setError((await ask('who_guess', part)).error ?? '');
  };
  const choosePlayer = (who: string) => {
    if (who !== guess.who || error) void send({ who });
  };

  return (
    <>
      <div className="tw:flex tw:items-center tw:gap-3">
        {round.track && <TrackLine track={round.track} />}
        <RoundClock round={round} className="tw:w-14 tw:phone-short:w-10" />
      </div>
      {candidates.length > INLINE_PLAYERS ? (
        <PlayerChoices names={candidates} chosen={guess.who} onChoose={choosePlayer} />
      ) : (
        <div className="tw:flex tw:flex-col tw:gap-1">
          <p className={cn(titleClass, 'tw:phone-short:text-sm tw:phone-short:leading-tight')}>Qui a mis ça ?</p>
          <Choices label="Qui a mis ça ?" values={candidates} chosen={guess.who} columns={candidates.length > 4 ? 3 : 2} compact onChoose={choosePlayer} />
        </div>
      )}
      <div className="tw:flex tw:flex-col tw:gap-1">
        <p className={cn(titleClass, 'tw:phone-short:text-sm tw:phone-short:leading-tight')}>Pour quel thème ?</p>
        <Choices label="Pour quel thème ?" values={round.themes} chosen={guess.theme} columns={2} compact onChoose={theme => void send({ theme })} />
      </div>
      {error
        ? <p className="tw:m-0 tw:font-semibold tw:text-danger" role="alert">{error}</p>
        : <p className={hintClass}>Ton morceau ? Réponds quand même.</p>}
    </>
  );
}

function Result({ round, pseudo }: { round: WhoRound; pseudo: string }) {
  const { who, theme } = round.answer!;
  const points = round.results?.find(result => result.pseudo === pseudo)?.points;
  const seconds = Math.ceil(useRoundSeconds(round) ?? 0);
  return (
    <>
      {round.track && <TrackLine track={round.track} />}
      <p className="tw:m-0">C’était…</p>
      <p className="tw:m-0 tw:text-[2rem] tw:leading-[1.1] tw:font-black tw:wrap-anywhere tw:text-brand tw:dark:text-brand-neon">{who === pseudo ? 'Toi !' : who}</p>
      <p className="tw:m-0">pour « <b>{theme}</b> »</p>
      {who !== pseudo && (
        <p className={cn('tw:m-0 tw:text-xl tw:font-bold', points ? 'tw:text-success' : 'tw:text-danger')}>
          {points === undefined ? 'Pas de réponse cette fois' : `+${points} point${points > 1 ? 's' : ''}`}
        </p>
      )}
      {round.remainingMs !== undefined && <p className={hintClass}>La suite dans {seconds} s</p>}
    </>
  );
}

function Final({ round, pseudo }: { round: WhoRound; pseudo: string }) {
  const ranking = round.ranking ?? [];
  const score = ranking.find(player => player.pseudo === pseudo)?.score ?? 0;
  const rank = 1 + ranking.filter(player => player.score > score).length;
  return (
    <>
      <p className={titleClass}>Partie terminée !</p>
      <p className="tw:m-0 tw:text-[2.5rem] tw:leading-none tw:font-black tw:text-brand tw:dark:text-brand-neon">{rank === 1 ? '🏆 1er' : `${rank}e`}</p>
      <p className="tw:m-0 tw:text-xl tw:font-bold">{score} point{score > 1 ? 's' : ''}</p>
    </>
  );
}

/** Remplace le buzzer pendant « Qui a mis ça ? » : choix du morceau, réponses, puis résultat. */
const WhoPlayer = ({ round, pseudo, ask }: { round: WhoRound | null; pseudo: string; ask: Ask }) => (
  <section aria-label="Qui a mis ça ?" className={cn(cardClass, round?.phase === 'guessing' && 'tw:phone-short:gap-1.5 tw:phone-short:p-2')}>
    {/* Les clés oublient les choix du tirage ou du morceau précédent */}
    {!round ? <p className={titleClass}>Prépare-toi…</p>
      : round.phase === 'lobby' ? (
        <>
          <p className={titleClass}>✓ Tu es dans la partie !</p>
          <p className="tw:m-0">Quand l’admin démarre, tu as {(round.totalMs ?? 60_000) / 1000} secondes pour choisir en secret un thème et un morceau.</p>
          <p className={hintClass}>Ensuite, à toi de deviner qui a mis quoi.</p>
        </>
      ) : round.phase === 'picking' ? <Picker key={round.id} round={round} ask={ask} />
        : round.phase === 'guessing' ? <Guesser key={`${round.id}-${round.number}`} round={round} ask={ask} />
          : round.phase === 'revealed' ? <Result round={round} pseudo={pseudo} />
            : <Final round={round} pseudo={pseudo} />}
  </section>
);

export default WhoPlayer;
