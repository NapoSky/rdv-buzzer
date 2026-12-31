import type { Server, Socket } from 'socket.io';
import roomModule = require('../models/Room');
import logger = require('../utils/logger');
import spotify = require('./spotifyService');
import { chorus } from './lyricsGameService';
import { trackLines } from './lyricsService';
import { whoThemes } from './whoThemes';
import type { FoundTrack, RoomOptions, RoomState, TrackSearch } from '../types/game';

interface Choice {
  pseudo: string;
  theme: string;
  track: FoundTrack;
  /** Début du refrain, cherché dès le choix du morceau. */
  chorusStartMs: number;
}
interface Guess { who?: string; theme?: string }

/**
 * « Qui a mis ça ? » : chacun choisit en secret un thème et un morceau, puis tout le monde cherche qui et quoi.
 * La manche lance elle-même ses morceaux : elle ne dépend pas de `room.currentTrack`.
 */
interface Game {
  /** Change à chaque tirage : les écrans oublient alors le précédent. */
  id: number;
  /** `lobby` : les joueurs arrivent, l'admin n'a pas encore démarré. */
  phase: 'lobby' | 'picking' | 'guessing' | 'revealed' | 'finished';
  /** Manche en cours, à partir de 1. */
  round: number;
  themes: string[];
  picks: Map<string, Choice>;
  /** Ordre de passage, tiré au lancement. */
  order: Choice[];
  index: number;
  /** Par pseudo, comme `picks` : une reconnexion change l'identifiant du joueur. */
  guesses: Map<string, Guess>;
  /** Pseudos éligibles pour le morceau en cours, communs à tous les joueurs. */
  candidates: string[];
  results: (Guess & { pseudo: string; points: number })[];
  /** Résultats de recherche : un joueur ne peut choisir que ce que Spotify a renvoyé. */
  found: Map<string, FoundTrack>;
  busy?: boolean;
  /** Joueurs connectés, attendus pendant le choix. */
  expected?: number;
  /** Pour l'admin : pourquoi la musique n'est pas partie toute seule. */
  notice?: string;
  remainingMs?: number;
  running?: boolean;
  timer?: ReturnType<typeof setInterval>;
}

// Quatre thèmes du même ton se confondraient ; les personnels aident à démasquer les joueurs
const STANDARD_DRAW = { wtf: 2, chill: 1, perso: 1 };
const THEME_COUNT = 4;
const MIN_PICKS = 2;
const MAX_CANDIDATES = 6;
/** Réglages de la salle : valeur par défaut, minimum, maximum. */
const SETTINGS = {
  whoPickSeconds: [60, 15, 300],
  whoAnswerSeconds: [30, 5, 120],
  whoRounds: [3, 1, 20],
  whoNextSeconds: [15, 5, 120],
} as const;
type Setting = keyof typeof SETTINGS;
type WhoSettings = Pick<RoomOptions, Setting | 'whoFamily'>;
// Tout le monde est prêt : le temps de lever les yeux vers l'écran
const ALL_READY_MS = 3_000;
// Une réponse de dernière seconde est encore en route
const LATE_ANSWER_MS = 600;
// Le début de la ligne, avant qu'elle soit chantée
const RUN_UP_MS = 1_000;
// Un refrain trop tardif laisserait le morceau finir avant les réponses
const PLAYBACK_MARGIN_MS = 15_000;
// Spotify met un moment à annoncer le nouveau morceau, parfois sous un autre identifiant
const START_TIMEOUT_MS = 5_000;
// La recherche se fait pendant la frappe : large pour un joueur, trop peu pour épuiser le quota Spotify
const SEARCH_WINDOW_MS = 10_000;
const SEARCHES_PER_WINDOW = 15;
const MAX_SEARCH_OFFSET = 90;
const MAX_CACHED_SEARCHES = 500;
const DEFAULT_BACKOFF_MS = 10_000;
const TICK_MS = 100;

const games = new WeakMap<RoomState, Game>();
/** Thèmes déjà tirés dans la salle, oubliés quand une famille est épuisée. */
const usedThemes = new WeakMap<RoomState, Set<string>>();
/** Recherches déjà faites dans la salle : les joueurs tapent souvent les mêmes débuts de mots. */
const searches = new WeakMap<RoomState, Map<string, TrackSearch>>();
type SearchAnswer = Awaited<ReturnType<typeof spotify.searchTracks>>;
/** Demandes en route : deux joueurs qui cherchent la même chose n'en font qu'une. */
const pendingSearches = new WeakMap<RoomState, Map<string, Promise<SearchAnswer>>>();
/** Spotify a demandé d'attendre : insister bloquerait aussi la lecture. */
const blockedUntil = new WeakMap<RoomState, number>();
const BUSY = 'Spotify est débordé, réessaie dans quelques secondes.';
let lastId = 0;

function shuffle<T>(items: T[]) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function drawThemes(room: RoomState) {
  const used = usedThemes.get(room) ?? new Set<string>();
  usedThemes.set(room, used);
  const { whoFamily = 'standard' } = room.options;
  const draw = whoFamily === 'standard' ? STANDARD_DRAW
    // Une famille différente par thème
    : whoFamily === 'tout' ? Object.fromEntries(shuffle(Object.keys(whoThemes)).slice(0, THEME_COUNT).map(family => [family, 1]))
    : { [whoFamily]: THEME_COUNT };
  return shuffle(Object.entries(draw).flatMap(([family, count]) => {
    const all = whoThemes[family as keyof typeof whoThemes];
    if (all.filter(theme => !used.has(theme)).length < count) all.forEach(theme => used.delete(theme));
    const drawn = shuffle(all.filter(theme => !used.has(theme))).slice(0, count);
    drawn.forEach(theme => used.add(theme));
    return drawn;
  }));
}

function newGame(room: RoomState, phase: 'lobby' | 'picking' = 'lobby', round = 1) {
  clearInterval(games.get(room)?.timer);
  const game: Game = {
    id: ++lastId, phase, round, themes: phase === 'lobby' ? [] : drawThemes(room), picks: new Map(), order: [], index: -1, guesses: new Map(), candidates: [], results: [], found: new Map(),
  };
  games.set(room, game);
  return game;
}

function gameOf(roomCode?: string) {
  const room = roomModule.Room.get(roomCode);
  return room?.options.whoGame ? { room, game: games.get(room) ?? newGame(room) } : undefined;
}

const isCurrent = (room: RoomState, game: Game) => roomModule.Room.get(room.code) === room && games.get(room) === game;

const settingOf = ({ options }: RoomState, name: Setting) => options[name] ?? SETTINGS[name][0];
const pickMs = (room: RoomState) => settingOf(room, 'whoPickSeconds') * 1000;
const answerMs = (room: RoomState) => settingOf(room, 'whoAnswerSeconds') * 1000;
const nextMs = (room: RoomState) => settingOf(room, 'whoNextSeconds') * 1000;
const roundDuration = (room: RoomState, phase: Game['phase']) =>
  phase === 'guessing' ? answerMs(room) : phase === 'revealed' ? nextMs(room) : pickMs(room);

/** Garde les réglages présents, ramenés dans leurs limites. */
export function validWhoSettings(values: Partial<Record<keyof WhoSettings, unknown>>) {
  const valid: WhoSettings = {};
  const family = values.whoFamily;
  if (family === 'standard' || family === 'tout' || (typeof family === 'string' && Object.hasOwn(whoThemes, family))) valid.whoFamily = family as WhoSettings['whoFamily'];
  for (const [name, [, min, max]] of Object.entries(SETTINGS) as [Setting, readonly [number, number, number]][]) {
    const value = values[name];
    if (typeof value === 'number' && Number.isFinite(value)) valid[name] = Math.min(max, Math.max(min, Math.round(value)));
  }
  return valid;
}

const playersOf = (room: RoomState) => Object.values(room.players).filter(player => !player.isAdmin);

/** Identique pour tous, admin compris : il peut jouer depuis son téléphone. Rien n'y trahit l'auteur avant la révélation. */
function describe(room: RoomState, game: Game) {
  const { id, phase, themes, picks, order, index, guesses, results, running } = game;
  const current = order[index];
  return {
    id,
    phase,
    themes,
    ready: Array.from(picks.keys()).sort((a, b) => a.localeCompare(b)),
    round: game.round,
    rounds: settingOf(room, 'whoRounds'),
    number: index + 1,
    total: order.length,
    track: current?.track,
    answered: guesses.size,
    candidates: phase === 'guessing' ? game.candidates : undefined,
    expected: game.expected,
    notice: game.notice,
    totalMs: roundDuration(room, phase),
    remainingMs: game.remainingMs === undefined ? undefined : Math.max(0, Math.round(game.remainingMs)),
    running,
    answer: phase === 'revealed' ? { who: current.pseudo, theme: current.theme } : undefined,
    results: phase === 'revealed' ? results : undefined,
    ranking: phase === 'finished'
      ? playersOf(room).map(({ pseudo, score }) => ({ pseudo, score: score || 0 })).sort((a, b) => b.score - a.score)
      : undefined,
  };
}

const publish = (server: Server, room: RoomState, game: Game) => server.to(room.code).emit('who_round', describe(room, game));

/** Compte à rebours, figé tant que `held`. */
function countDown(server: Server, room: RoomState, game: Game, { ms, held, onTick, onEnd }: {
  ms: number; held: () => boolean; onTick?: () => void; onEnd: () => void;
}) {
  clearInterval(game.timer);
  game.remainingMs = ms;
  game.running = !held();
  publish(server, room, game);

  let last = Date.now();
  game.timer = setInterval(() => {
    if (!isCurrent(room, game)) return clearInterval(game.timer);
    const now = Date.now();
    if (game.running) game.remainingMs -= now - last;
    last = now;
    if (held() === game.running) {
      game.running = !game.running;
      publish(server, room, game);
    }
    onTick?.();
    if (game.remainingMs <= -LATE_ANSWER_MS) {
      clearInterval(game.timer);
      onEnd();
    }
  }, TICK_MS);
}

/** Nouveau tirage : chacun choisit dans le temps imparti, et la musique part dès que tout le monde est prêt. */
function startPicking(server: Server, room: RoomState, previous: Game, round = previous.round) {
  if (previous.phase === 'revealed') void spotify.pausePlayback(room.code);
  // Se connecter à Spotify fait quitter la page à l'admin, ce qui met la partie en pause : démarrer la lève
  if (room.paused) {
    roomModule.Room.setPaused(room.code, false);
    server.to(room.code).emit('game_paused', { paused: false });
  }
  const game = newGame(room, 'picking', round);
  const waiting = () => playersOf(room).filter(player => !player.disconnected);
  game.expected = waiting().length;
  const onEnd = () => {
    if (game.picks.size >= MIN_PICKS) return void launch(server, room, game);
    game.notice = `Il faut au moins ${MIN_PICKS} morceaux : le compteur repart.`;
    pick();
  };
  const pick = () => countDown(server, room, game, {
    ms: pickMs(room),
    held: () => room.paused,
    onEnd,
    onTick: () => {
      const players = waiting();
      const allReady = game.picks.size >= MIN_PICKS && players.every(({ pseudo }) => game.picks.has(pseudo));
      const hurry = allReady && game.remainingMs > ALL_READY_MS;
      if (hurry) game.remainingMs = ALL_READY_MS;
      if (!hurry && players.length === game.expected) return;
      game.expected = players.length;
      publish(server, room, game);
    },
  });
  pick();
}

/** Après une réponse : le morceau suivant, sinon la manche suivante, sinon la fin de la partie. */
function advance(server: Server, room: RoomState, game: Game) {
  if (game.index + 1 < game.order.length) return launch(server, room, game);
  if (game.round < settingOf(room, 'whoRounds')) return startPicking(server, room, game, game.round + 1);
  clearInterval(game.timer);
  game.phase = 'finished';
  game.remainingMs = game.running = undefined;
  void spotify.pausePlayback(room.code);
  publish(server, room, game);
}

/** Lance le morceau suivant. Un échec laisse les choix intacts : l'admin peut réessayer. */
async function launch(server: Server, room: RoomState, game: Game) {
  if (game.busy) return;
  game.busy = true;
  try {
    const result = await playNext(server, room, game);
    if (!('error' in result) || !isCurrent(room, game)) return;
    clearInterval(game.timer);
    game.remainingMs = game.running = undefined;
    game.notice = result.error;
    publish(server, room, game);
  } catch (error) {
    logger.error('WHO_GAME', 'Échec du lancement', error);
  } finally {
    game.busy = false;
  }
}

function reveal(server: Server, room: RoomState, game: Game) {
  const { pseudo: author, theme } = game.order[game.index];
  game.phase = 'revealed';
  // L'auteur répond pour donner le change : ses réponses ne comptent pas
  game.results = Array.from(game.guesses, ([pseudo, guess]) => ({
    ...guess, pseudo, points: pseudo === author ? 0 : Number(guess.who === author) + Number(guess.theme === theme),
  })).filter(({ pseudo }) => pseudo !== author).sort((a, b) => b.points - a.points);
  for (const { pseudo, points } of game.results) {
    const player = Object.values(room.players).find(candidate => candidate.pseudo === pseudo);
    if (player) player.score = (player.score || 0) + points;
  }
  server.to(room.code).emit('update_players', room.players);
  countDown(server, room, game, { ms: nextMs(room), held: () => room.paused, onEnd: () => void advance(server, room, game) });
  roomModule.Room.persistToRedis(room.code).catch(error => {
    logger.error('WHO_GAME', 'Erreur de persistence Redis', error);
  });
}

/** Lance le morceau suivant, puis le compte à rebours, figé tant que la musique ne joue pas. */
async function playNext(server: Server, room: RoomState, game: Game): Promise<{ success: true } | { error: string }> {
  const order = game.phase === 'picking' ? shuffle(Array.from(game.picks.values())) : game.order;
  const { track, chorusStartMs, pseudo } = order[game.index + 1];
  const startMs = Math.max(0, Math.min(chorusStartMs, track.durationMs - answerMs(room) - PLAYBACK_MARGIN_MS));
  const played = await spotify.playTrack(room.code, track.id, startMs);
  if (!isCurrent(room, game)) return { success: true };
  if (!played.success) {
    return { error: played.error === 'NO_ACTIVE_DEVICE'
      ? 'Aucun appareil actif : lance un morceau dans Spotify, puis réessaie.'
      : played.error === 'NOT_AUTHENTICATED' ? 'Connecte d’abord Spotify.' : ('message' in played && played.message) || played.error };
  }

  game.order = order;
  game.index++;
  game.phase = 'guessing';
  // Le tirage appartient au morceau. L'ordre alphabétique ne donne pas d'indice sur l'auteur.
  const others = Array.from(game.picks.keys()).filter(name => name !== pseudo);
  game.candidates = [pseudo, ...shuffle(others).slice(0, MAX_CANDIDATES - 1)].sort((a, b) => a.localeCompare(b));
  game.guesses = new Map();
  game.results = [];
  game.notice = undefined;
  const startedAt = Date.now();
  let started = false;
  const held = () => {
    const { playback } = room;
    // Un relevé d'avant le lancement décrit encore le morceau précédent
    if (playback && playback.at >= startedAt && playback.trackId === track.id) started = true;
    if (Date.now() - startedAt > START_TIMEOUT_MS) started = true;
    return room.paused || !started || playback?.playing === false;
  };
  countDown(server, room, game, { ms: answerMs(room), held, onEnd: () => reveal(server, room, game) });
  return { success: true };
}

async function findChorus(pick: Choice) {
  // Une recherche en échec est déjà journalisée par le service : le morceau part alors du début
  const lines = await trackLines(pick.track, pick.track.durationMs).catch(() => []);
  const start = chorus(lines);
  if (start === undefined) return;
  pick.chorusStartMs = Math.max(0, lines[start - 1].timeMs - RUN_UP_MS);
}

/** Pour un écran qui arrive ou revient en cours de partie. */
export function sendWhoRound(socket: Socket, roomCode: string) {
  const { room, game } = gameOf(roomCode) ?? {};
  if (!game) return;
  const pseudo = room.players[socket.id]?.pseudo;
  const pick = game.picks.get(pseudo);
  socket.emit('who_round', {
    ...describe(room, game),
    mine: { pick: pick && { theme: pick.theme, track: pick.track }, guess: game.guesses.get(pseudo) },
  });
}

export function attachWhoGameHandlers(socket: Socket, server: Server) {
  let recentSearches: number[] = [];

  /** `admin` : réservé à l'admin de la salle ; sinon aux joueurs. */
  const listen = (event: string, admin: boolean, handle: (context: { room: RoomState; game: Game; pseudo: string }, data: any) => unknown) => {
    socket.on(event, async (data, callback) => {
      const reply = typeof callback === 'function' ? callback : () => {};
      const context = gameOf(data?.roomCode);
      const player = context?.room.players[socket.id];
      const allowed = admin ? context?.room.adminId === socket.id : player && !player.isAdmin;
      if (!context || !allowed) return reply({ error: 'Impossible pour le moment' });
      try {
        reply(await handle({ ...context, pseudo: player?.pseudo }, data) ?? { success: true });
      } catch (error) {
        logger.error('WHO_GAME', `Échec de ${event}`, error);
        reply({ error: 'Une erreur est survenue, réessaie.' });
      }
    });
  };

  /** Passe par la mémoire de la salle, et freine un joueur qui en demande trop. */
  const find = async (room: RoomState, game: Game, key: string, request: () => Promise<SearchAnswer>) => {
    const cache = searches.get(room) ?? new Map<string, TrackSearch>();
    searches.set(room, cache);
    let result = cache.get(key);
    if (!result) {
      const pending = pendingSearches.get(room) ?? new Map<string, Promise<SearchAnswer>>();
      pendingSearches.set(room, pending);
      let asked = pending.get(key);
      if (!asked) {
        const now = Date.now();
        if (now < (blockedUntil.get(room) ?? 0)) return { error: BUSY };
        recentSearches = recentSearches.filter(at => now - at < SEARCH_WINDOW_MS);
        if (recentSearches.length >= SEARCHES_PER_WINDOW) return { error: 'Doucement, réessaie dans quelques secondes.' };
        recentSearches.push(now);
        asked = request().finally(() => pending.delete(key));
        pending.set(key, asked);
      }
      const answer = await asked;
      if ('error' in answer) {
        if (answer.error === 'RATE_LIMITED') blockedUntil.set(room, Date.now() + (answer.retryAfterMs ?? DEFAULT_BACKOFF_MS));
        return { error: answer.error === 'NOT_AUTHENTICATED' ? 'L’admin doit d’abord connecter Spotify.'
          : answer.error === 'RATE_LIMITED' ? BUSY : 'La recherche Spotify a échoué, réessaie.' };
      }
      result = answer;
      if (cache.size >= MAX_CACHED_SEARCHES) cache.clear();
      cache.set(key, result);
    }
    for (const track of result.tracks) game.found.set(track.id, track);
    return result;
  };

  listen('who_search', false, async ({ room, game }, { query, offset }) => {
    if (game.phase !== 'picking') return { error: 'Trop tard, la partie a commencé !' };
    const text = typeof query === 'string' ? query.trim().slice(0, 100) : '';
    if (text.length < 2) return { error: 'Tape au moins deux lettres.' };
    const from = Number.isInteger(offset) ? Math.min(MAX_SEARCH_OFFSET, Math.max(0, offset)) : 0;
    const result = await find(room, game, `${from} ${text.toLowerCase()}`, () => spotify.searchTracks(room.code, text, from));
    return 'error' in result ? result : { ...result, more: result.more && from < MAX_SEARCH_OFFSET };
  });

  // Seulement une playlist trouvée par une recherche de la salle
  listen('who_playlist', false, async ({ room, game }, { playlistId }) => {
    if (game.phase !== 'picking') return { error: 'Trop tard, la partie a commencé !' };
    if (!Array.from(searches.get(room)?.values() ?? []).some(({ playlist }) => playlist && playlist.id === playlistId)) return { error: 'Playlist inconnue.' };
    return find(room, game, `playlist ${playlistId}`, async () => {
      const answer = await spotify.playlistTracks(room.code, playlistId);
      if (!('error' in answer)) return { ...answer, more: false };
      // Privée ou retirée : retenue comme vide, pour ne pas la redemander
      return answer.error === 'FORBIDDEN' || answer.error === 'NO_ACTIVE_DEVICE' ? { tracks: [], more: false } : answer;
    });
  });

  listen('who_pick', false, ({ room, game, pseudo }, { theme, trackId }) => {
    const track = game.found.get(trackId);
    if (game.phase !== 'picking' || game.busy) return { error: 'Trop tard, la partie a commencé !' };
    if (!track || !game.themes.includes(theme)) return { error: 'Choisis un thème et un morceau.' };
    // Le même morceau deux fois aurait deux bonnes réponses
    if (Array.from(game.picks.values()).some(pick => pick.pseudo !== pseudo && pick.track.id === trackId)) {
      return { error: 'Quelqu’un a déjà pris ce morceau, trouves-en un autre !' };
    }
    const pick: Choice = { pseudo, theme, track, chorusStartMs: 0 };
    game.picks.set(pseudo, pick);
    void findChorus(pick);
    publish(server, room, game);
  });

  listen('who_guess', false, ({ room, game, pseudo }, { who, theme, roundId, number }) => {
    if (game.phase !== 'guessing' || (roundId !== undefined && (roundId !== game.id || number !== game.index + 1))) {
      return { error: 'Ce morceau est terminé.' };
    }
    if (who === undefined && theme === undefined) return { error: 'Choisis un joueur ou un thème.' };
    if (who !== undefined && !game.candidates.includes(who)) return { error: 'Ce joueur ne fait pas partie des choix.' };
    if (theme !== undefined && !game.themes.includes(theme)) return { error: 'Ce thème ne fait pas partie des choix.' };
    const guess = { ...game.guesses.get(pseudo) };
    if (who !== undefined) guess.who = who;
    if (theme !== undefined) guess.theme = theme;
    const first = !game.guesses.has(pseudo);
    game.guesses.set(pseudo, guess);
    // Le nombre de réponses seulement : leur contenu reste secret jusqu'à la fin
    if (first) publish(server, room, game);
  });

  // L'étape affichée par l'admin est vérifiée : un double appui ne saute pas la suivante
  listen('who_next', true, async ({ room, game }, { phase, number }) => {
    if (game.busy || phase !== game.phase || number !== game.index + 1) return;
    if (game.phase === 'guessing') return reveal(server, room, game);
    if (game.phase === 'lobby') {
      if (!spotify.isRoomConnected(room.code)) return { error: 'Connecte d’abord Spotify.' };
      return startPicking(server, room, game);
    }
    if (game.phase === 'picking' && game.picks.size < MIN_PICKS) return { error: `Il faut au moins ${MIN_PICKS} morceaux.` };
    if (game.phase === 'finished') return startPicking(server, room, game, 1);
    await (game.phase === 'revealed' ? advance : launch)(server, room, game);
  });

  // Le compteur en cours suit le réglage qui le concerne
  listen('who_settings', true, ({ room, game }, { settings }) => {
    const valid = validWhoSettings(settings ?? {});
    if (!Object.keys(valid).length) return { error: 'Réglage invalide' };
    if (valid.whoRounds !== undefined && game.phase !== 'finished') {
      valid.whoRounds = Math.max(game.round, valid.whoRounds);
    }
    const before = roundDuration(room, game.phase);
    Object.assign(room.options, valid);
    const change = roundDuration(room, game.phase) - before;
    if (change && game.remainingMs !== undefined) {
      const minimum = game.phase === 'guessing' ? Math.min(game.remainingMs, ALL_READY_MS) : ALL_READY_MS;
      game.remainingMs = Math.max(minimum, game.remainingMs + change);
    }
    server.to(room.code).emit('room_options_updated', room.options);
    publish(server, room, game);
    roomModule.Room.persistToRedis(room.code).catch(error => {
      logger.error('WHO_GAME', 'Erreur de persistence Redis', error);
    });
  });

  listen('who_themes', true, ({ room, game }) => {
    if (game.busy || (game.phase !== 'picking' && game.phase !== 'revealed')) return { error: 'Impossible pour le moment' };
    startPicking(server, room, game);
  });
}
