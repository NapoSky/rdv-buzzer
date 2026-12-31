import React, { useState } from 'react';
import Button from '../../ui/Button';
import { cn } from '../../ui/cn';
import { Input } from '../../ui/Field';
import Modal from '../../ui/Modal';
import RoundClock, { useRoundSeconds } from '../../shared/RoundClock';
import type { FoundTrack, WhoRound } from '../../../types/game';

type Ask = (event: string, data: object) => Promise<{ error?: string; tracks?: FoundTrack[] }>;
interface Props { round: WhoRound; ask: Ask }

const cardClass = 'tw:mx-auto tw:box-border tw:flex tw:w-full tw:max-w-[460px] tw:shrink-0 tw:flex-col tw:gap-3 tw:rounded-card tw:bg-white/85 tw:p-4 tw:text-center tw:shadow-card tw:compact:gap-2 tw:compact:p-2.5 tw:dark:bg-[#1b2740] tw:dark:text-ink-dark';
const titleClass = 'tw:m-0 tw:font-bold';
const hintClass = 'tw:m-0 tw:text-[0.85rem] tw:opacity-75';

function Choices({ label, values, chosen, columns, onChoose }: { label: string; values: string[]; chosen?: string; columns?: boolean; onChoose: (value: string) => void }) {
  return (
    <div role="group" aria-label={label} className={columns ? 'tw:grid tw:grid-cols-2 tw:gap-2' : 'tw:flex tw:flex-wrap tw:justify-center tw:gap-2'}>
      {values.map(value => (
        <button
          key={value}
          type="button"
          aria-pressed={value === chosen}
          className={cn(
            'tw:min-h-11 tw:max-w-full tw:cursor-pointer tw:rounded-lg tw:border-2 tw:border-solid tw:px-3 tw:py-1.5 tw:text-[0.9rem] tw:leading-[1.2] tw:font-semibold tw:wrap-anywhere tw:touch-manipulation',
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

function TrackLine({ track }: { track: FoundTrack }) {
  return (
    <span className="tw:flex tw:min-w-0 tw:flex-1 tw:items-center tw:gap-3 tw:text-left">
      <img className="tw:size-11 tw:shrink-0 tw:rounded tw:object-cover" src={track.artworkUrl ?? '/default-album-art.png'} alt="" />
      <span className="tw:min-w-0 tw:flex-1">
        <b className="tw:block tw:truncate">{track.title}</b>
        <span className="tw:block tw:truncate tw:text-[0.85rem] tw:opacity-75">{track.artist}</span>
      </span>
    </span>
  );
}

function Picker({ round, ask }: Props) {
  const seconds = Math.ceil(useRoundSeconds(round) ?? 0);
  const [saved, setSaved] = useState(round.mine?.pick);
  const [theme, setTheme] = useState(saved?.theme);
  const [editing, setEditing] = useState(!saved);
  const [searching, setSearching] = useState(false);
  const [tracks, setTracks] = useState<FoundTrack[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (event: string, data: object) => {
    setBusy(true);
    setError('');
    const answer = await ask(event, data);
    setBusy(false);
    if (answer.error) setError(answer.error);
    return answer;
  };

  const choose = async (track: FoundTrack) => {
    if ((await run('who_pick', { theme, trackId: track.id })).error) return;
    setSaved({ theme: theme!, track });
    setSearching(false);
    setEditing(false);
  };

  if (saved && !editing) {
    return (
      <>
        <p className={titleClass}>✓ C’est noté, garde le secret !</p>
        <TrackLine track={saved.track} />
        <p className="tw:m-0">Thème : <b>{saved.theme}</b></p>
        <p className={hintClass}>{round.ready.length} sur {round.expected ?? round.ready.length} prêts. La musique part quand tout le monde a choisi, ou dans {seconds} s.</p>
        <Button variant="secondary" onClick={() => setEditing(true)}>Changer</Button>
      </>
    );
  }

  return (
    <>
      <div className="tw:flex tw:items-center tw:justify-between tw:gap-3">
        <p className={titleClass}>1. Choisis un thème en secret</p>
        <RoundClock round={round} className="tw:w-12" />
      </div>
      <Choices label="Thèmes" values={round.themes} chosen={theme} columns onChoose={setTheme} />
      <p className={titleClass}>2. Trouve un morceau qui colle</p>
      <Button disabled={!theme} onClick={() => { setError(''); setSearching(true); }}>{theme ? '🔍 Chercher un morceau' : 'Choisis d’abord un thème'}</Button>
      {/* Le thème a pu changer entre-temps : le morceau gardé le suit */}
      {saved && <Button variant="ghost" disabled={busy} onClick={() => void choose(saved.track)}>Garder « {saved.track.title} »</Button>}
      {error && !searching && <p className="tw:m-0 tw:font-semibold tw:text-danger" role="alert">{error}</p>}
      {/* Plein écran, champ tout en haut : le clavier du téléphone couvre la moitié basse */}
      <Modal
        open={searching}
        title={<span className="tw:flex tw:items-center tw:gap-3"><RoundClock round={round} className="tw:w-10" /><span className="tw:line-clamp-1">{theme}</span></span>}
        onClose={() => setSearching(false)}
        className="tw:inset-0! tw:h-dvh! tw:max-h-none! tw:w-full! tw:max-w-none! tw:translate-0! tw:rounded-none!"
        bodyClassName="tw:mx-auto tw:box-border tw:flex tw:w-full tw:max-w-[560px] tw:flex-1 tw:flex-col tw:gap-3 tw:px-3! tw:py-3! tw:text-center"
      >
      <form
        className="tw:flex tw:shrink-0 tw:gap-2"
        onSubmit={async (event) => {
          event.preventDefault();
          const query = new FormData(event.currentTarget).get('query');
          // Le clavier du téléphone cacherait les résultats
          (document.activeElement as HTMLElement | null)?.blur();
          const answer = await run('who_search', { query });
          if (answer.tracks) setTracks(answer.tracks);
        }}
      >
        <Input type="search" name="query" aria-label="Titre ou artiste" placeholder="Titre ou artiste" enterKeyHint="search" autoComplete="off" autoFocus minLength={2} maxLength={100} required />
        <Button type="submit" className="tw:shrink-0" disabled={busy} aria-label="Chercher">🔍</Button>
      </form>
      {error && <p className="tw:m-0 tw:font-semibold tw:text-danger" role="alert">{error}</p>}
      {tracks?.length === 0 && <p className={hintClass}>Rien trouvé, essaie autrement.</p>}
      {!!tracks?.length && (
        <ul className="tw:m-0 tw:flex tw:min-h-0 tw:flex-1 tw:list-none tw:flex-col tw:gap-1 tw:overflow-y-auto tw:p-0">
          {tracks.map(track => (
            <li key={track.id}>
              <button
                type="button"
                className="tw:flex tw:w-full tw:cursor-pointer tw:rounded-lg tw:border-0 tw:bg-black/5 tw:p-1.5 tw:text-inherit tw:disabled:opacity-60 tw:dark:bg-white/10"
                disabled={busy}
                onClick={() => void choose(track)}
              >
                <TrackLine track={track} />
              </button>
            </li>
          ))}
        </ul>
      )}
      </Modal>
    </>
  );
}

function Guesser({ round, ask }: Props) {
  const [guess, setGuess] = useState(round.mine?.guess ?? {});
  const [error, setError] = useState('');
  const send = async (part: { who?: string; theme?: string }) => {
    setGuess(previous => ({ ...previous, ...part }));
    setError((await ask('who_guess', part)).error ?? '');
  };

  return (
    <>
      <div className="tw:flex tw:items-center tw:gap-3">
        {round.track && <TrackLine track={round.track} />}
        <RoundClock round={round} className="tw:w-14" />
      </div>
      <p className={titleClass}>Qui a mis ça ?</p>
      <Choices label="Qui a mis ça ?" values={round.ready} chosen={guess.who} onChoose={who => void send({ who })} />
      <p className={titleClass}>Pour quel thème ?</p>
      <Choices label="Pour quel thème ?" values={round.themes} chosen={guess.theme} columns onChoose={theme => void send({ theme })} />
      {error
        ? <p className="tw:m-0 tw:font-semibold tw:text-danger" role="alert">{error}</p>
        : <p className={hintClass}>C’est ton morceau ? Réponds quand même, pour brouiller les pistes.</p>}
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
  <div className={cardClass}>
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
  </div>
);

export default WhoPlayer;
