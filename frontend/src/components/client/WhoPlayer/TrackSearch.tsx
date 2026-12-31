import React, { useEffect, useRef, useState } from 'react';
import { Cross2Icon } from '@radix-ui/react-icons';
import Button from '../../ui/Button';
import { cn } from '../../ui/cn';
import { Input } from '../../ui/Field';
import Modal from '../../ui/Modal';
import RoundClock from '../../shared/RoundClock';
import { whoIdeas } from '../../../utils/whoIdeas';
import type { FoundTrack, WhoRound } from '../../../types/game';
import TrackLine from './TrackLine';

interface Playlist { id: string; name: string }
export type Ask = (event: string, data: object) => Promise<{ success?: boolean; error?: string; tracks?: FoundTrack[]; more?: boolean; playlist?: Playlist; playlistFirst?: boolean }>;
interface Props {
  open: boolean;
  theme?: string;
  round: WhoRound;
  ask: Ask;
  onClose: () => void;
  /** Renvoie la raison d'un refus. */
  onChoose: (track: FoundTrack) => Promise<string | undefined>;
}

// Une pause dans la frappe : chercher à chaque lettre épuiserait le quota Spotify, partagé par toute la salle
const TYPING_PAUSE_MS = 400;
const LIVE_LENGTH = 3;
const PAGE = 10;
const IDEAS = 8;

const drawIdeas = () => [...whoIdeas].sort(() => Math.random() - 0.5).slice(0, IDEAS);

/** Spotify renvoie souvent le même titre depuis plusieurs albums. */
function withoutDuplicates(tracks: FoundTrack[]) {
  const seen = new Set<string>();
  return tracks.filter(({ title, artist }) => {
    const key = `${title.replace(/\s[-([][^-([]*remaster.*$/i, '')}|${artist}`.toLowerCase();
    return !seen.has(key) && seen.add(key);
  });
}

/** Recherche en plein écran. Reste montée une fois fermée : la frappe et les résultats sont retrouvés à la réouverture. */
const TrackSearch = ({ open, theme, round, ask, onClose, onChoose }: Props) => {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ query: string; tracks: FoundTrack[]; loaded: number; more: boolean; playlist?: Playlist } | null>(null);
  /** Titres de la playlist ouverte ; absent : on montre les titres trouvés. */
  const [opened, setOpened] = useState<{ id: string; tracks?: FoundTrack[] } | null>(null);
  const [pending, setPending] = useState(false);
  const [choosing, setChoosing] = useState<string>();
  const [error, setError] = useState('');
  const [ideas, setIdeas] = useState(drawIdeas);
  const field = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(0);

  useEffect(() => () => clearTimeout(timer.current), []);

  const openPlaylist = async ({ id }: Playlist, asked = true) => {
    const search = latest.current;
    setOpened({ id });
    setError('');
    const { tracks, error } = await ask('who_playlist', { playlistId: id });
    if (search !== latest.current) return;
    if (tracks?.length) return setOpened(current => (current?.id === id ? { id, tracks: withoutDuplicates(tracks) } : current));
    // Playlist illisible : l'onglet disparaît, les titres trouvés restent
    setOpened(null);
    setFound(current => current && { ...current, playlist: undefined });
    if (asked) setError(error ?? 'Cette playlist est vide.');
  };

  const search = async (text: string, offset = 0) => {
    clearTimeout(timer.current);
    const id = ++latest.current;
    setPending(true);
    setError('');
    const { tracks, more = false, playlist, playlistFirst, error } = await ask('who_search', { query: text, offset });
    // Une réponse lente ne remplace pas une recherche plus récente
    if (id !== latest.current) return;
    setPending(false);
    if (!tracks) return setError(error ?? 'La recherche a échoué, réessaie.');
    setFound(previous => ({
      query: text, more, loaded: offset + PAGE,
      playlist: offset ? previous?.playlist : playlist,
      tracks: withoutDuplicates(offset && previous ? [...previous.tracks, ...tracks] : tracks),
    }));
    if (offset) return;
    if (playlist && (playlistFirst || !tracks.length)) void openPlaylist(playlist, false);
    else setOpened(null);
  };

  const type = (value: string) => {
    setQuery(value);
    clearTimeout(timer.current);
    const text = value.trim();
    if (!text) {
      latest.current++;
      setFound(null);
      setOpened(null);
      setPending(false);
      setError('');
    } else if (text.length >= LIVE_LENGTH && text !== found?.query) {
      timer.current = setTimeout(() => void search(text), TYPING_PAUSE_MS);
    }
  };

  // Le clavier du téléphone cache la moitié des résultats
  const hideKeyboard = () => field.current?.blur();

  const choose = async (track: FoundTrack) => {
    setChoosing(track.id);
    setError('');
    setError(await onChoose(track) ?? '');
    setChoosing(undefined);
  };

  const empty = found?.tracks.length === 0 && !found.playlist;
  const shown = opened ? opened.tracks : found?.tracks;
  const loading = opened ? !opened.tracks : pending;

  return (
    // Champ tout en haut : le clavier couvre la moitié basse
    <Modal
      open={open}
      title={<span className="tw:flex tw:items-center tw:gap-3"><RoundClock round={round} className="tw:w-10" /><span className="tw:line-clamp-2 tw:text-base tw:leading-tight">{theme}</span></span>}
      onClose={onClose}
      focusDialog={Boolean(found)}
      className="tw:inset-0! tw:h-dvh! tw:max-h-none! tw:w-full! tw:max-w-none! tw:translate-0! tw:rounded-none!"
      bodyClassName="tw:mx-auto tw:box-border tw:flex tw:w-full tw:max-w-[560px] tw:flex-1 tw:flex-col tw:gap-3 tw:px-3! tw:pt-3! tw:pb-0! tw:text-center"
    >
      <form
        className="tw:relative tw:shrink-0"
        onSubmit={(event) => {
          event.preventDefault();
          hideKeyboard();
          const text = query.trim();
          if (text.length >= 2 && (error || text !== found?.query)) void search(text);
        }}
      >
        <Input
          ref={field}
          type="search"
          className="tw:box-border tw:h-12 tw:pr-12 tw:[&::-webkit-search-cancel-button]:hidden"
          aria-label="Titre ou artiste"
          placeholder="🔍 Titre, artiste, ou les deux"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          autoFocus={!found}
          maxLength={100}
          value={query}
          onChange={({ target }) => type(target.value)}
        />
        {query && (
          <button
            type="button"
            aria-label="Effacer"
            className="tw:absolute tw:top-0 tw:right-0 tw:flex tw:size-12 tw:cursor-pointer tw:items-center tw:justify-center tw:border-0 tw:bg-transparent tw:p-0 tw:text-inherit tw:opacity-70"
            onClick={() => { type(''); field.current?.focus(); }}
          >
            <Cross2Icon className="tw:size-5" />
          </button>
        )}
      </form>

      {/* Pour les lecteurs d'écran : les résultats changent sans que le focus bouge */}
      <p className="tw:sr-only" role="status">{!loading && shown?.length ? `${shown.length} résultats${opened ? `, playlist ${found?.playlist?.name}` : ''}` : ''}</p>
      {error && <p className="tw:m-0 tw:font-semibold tw:text-danger" role="alert">{error}</p>}
      {empty && !pending && <p className="tw:m-0" role="status">Rien trouvé pour « {found.query} ». Essaie avec l’artiste seul.</p>}

      {(!found || empty) && !pending && (
        <div className="tw:flex tw:flex-col tw:items-center tw:gap-3">
          <p className="tw:m-0 tw:text-[0.85rem] tw:opacity-75">Pas d’idée ? Pioche un artiste :</p>
          <div className="tw:flex tw:flex-wrap tw:justify-center tw:gap-2">
            {ideas.map(idea => (
              <button
                key={idea}
                type="button"
                className="tw:min-h-11 tw:cursor-pointer tw:touch-manipulation tw:rounded-full tw:border-0 tw:bg-brand/10 tw:px-4 tw:text-[0.95rem] tw:font-semibold tw:text-inherit"
                onClick={() => { setQuery(idea); hideKeyboard(); void search(idea); }}
              >
                {idea}
              </button>
            ))}
          </div>
          <Button variant="ghost" size="sm" onClick={() => setIdeas(drawIdeas())}>🎲 D’autres idées</Button>
        </div>
      )}

      {found?.playlist && (
        <div className="tw:flex tw:shrink-0 tw:gap-2" role="group" aria-label="Où chercher">
          {[{ label: '🎵 Titres', active: !opened, open: () => setOpened(null) },
            { label: `🎧 ${found.playlist.name}`, active: Boolean(opened), open: () => void openPlaylist(found.playlist!) }].map(({ label, active, open }, index) => (
            <button
              key={index}
              type="button"
              aria-pressed={active}
              className={cn(
                'tw:min-h-11 tw:cursor-pointer tw:touch-manipulation tw:truncate tw:rounded-full tw:border-0 tw:px-4 tw:text-[0.9rem] tw:font-semibold',
                index ? 'tw:min-w-0 tw:flex-1' : 'tw:shrink-0',
                active ? 'tw:bg-brand tw:text-white' : 'tw:bg-brand/10 tw:text-inherit',
              )}
              onClick={() => { if (!active) open(); }}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {loading && !shown?.length && (
        <div className="tw:flex tw:flex-col tw:gap-1" role="status" aria-label="Recherche en cours">
          {Array.from({ length: 5 }, (_, index) => <span key={index} className="tw:h-14 tw:rounded-lg tw:bg-black/5 tw:motion-safe:animate-pulse tw:dark:bg-white/10" />)}
        </div>
      )}

      {found && !!shown?.length && (
        // La clé ramène en haut de la liste à chaque nouvelle recherche
        <ul
          key={`${found.query} ${opened?.id}`}
          aria-label="Résultats"
          aria-busy={pending}
          className={cn('tw:m-0 tw:flex tw:min-h-0 tw:flex-1 tw:list-none tw:flex-col tw:gap-1 tw:overflow-y-auto tw:overscroll-contain tw:p-0 tw:pb-4 tw:transition-opacity', pending && 'tw:opacity-50')}
          onTouchMove={hideKeyboard}
        >
          {shown.map(track => (
            <li key={track.id}>
              <button
                type="button"
                className={cn(
                  'tw:flex tw:w-full tw:cursor-pointer tw:touch-manipulation tw:rounded-lg tw:border-0 tw:p-1.5 tw:text-inherit tw:active:bg-brand/20',
                  track.id === choosing ? 'tw:bg-brand/20' : 'tw:bg-black/5 tw:dark:bg-white/10',
                )}
                disabled={Boolean(choosing)}
                onClick={() => void choose(track)}
              >
                <TrackLine track={track} />
              </button>
            </li>
          ))}
          {!opened && found.more && (
            <li><Button variant="ghost" className="tw:w-full" disabled={pending} onClick={() => void search(found.query, found.loaded)}>Voir plus de résultats</Button></li>
          )}
        </ul>
      )}
    </Modal>
  );
};

export default TrackSearch;
