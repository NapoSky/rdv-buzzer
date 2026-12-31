import type { Server, Socket } from 'socket.io';
import roomModule = require('../models/Room');
import logger = require('../utils/logger');
import spotify = require('./spotifyService');
import { chorus } from './lyricsGameService';
import { trackLines } from './lyricsService';
import { whoThemes } from './whoThemes';
import type { FoundTrack, RoomState } from '../types/game';

interface Pick {
  pseudo: string;
  theme: string;
  track: FoundTrack;
  /** Début du refrain, cherché dès le choix du morceau. */
  startMs: number;
}
interface Guess { who?: string; theme?: string }

/**
 * « Qui a mis ça ? » : chacun choisit en secret un thème et un morceau, puis tout le monde cherche qui et quoi.
 * La manche lance elle-même ses morceaux : elle ne dépend pas de `room.currentTrack`.
 */
interface Game {
  /** Change à chaque tirage : les écrans oublient alors le précédent. */
  id: number;
  phase: 'picking' | 'guessing' | 'revealed';
  themes: string[];
  picks: Map<string, Pick>;
  /** Ordre de passage, tiré au lancement. */
  order: Pick[];
  index: number;
  /** Par pseudo, comme `picks` : une reconnexion change l'identifiant du joueur. */
  guesses: Map<string, Guess>;
  results: (Guess & { pseudo: string; points: number })[];
  /** Résultats de recherche : un joueur ne peut choisir que ce que Spotify a renvoyé. */
  found: Map<string, FoundTrack>;
  busy?: boolean;
  remainingMs?: number;
  running?: boolean;
  timer?: ReturnType<typeof setInterval>;
}

// Quatre thèmes du même ton se confondraient ; les personnels aident à démasquer les joueurs
const DRAW = { wtf: 2, chill: 1, perso: 1 };
const MIN_PICKS = 2;
const GUESS_MS = 30_000;
// Une réponse de dernière seconde est encore en route
const LATE_ANSWER_MS = 600;
// Le début de la ligne, avant qu'elle soit chantée
const RUN_UP_MS = 1_000;
// Un refrain trop tardif laisserait le morceau finir avant les réponses
const MIN_LEFT_MS = GUESS_MS + 15_000;
// Spotify met un moment à annoncer le nouveau morceau, parfois sous un autre identifiant
const START_TIMEOUT_MS = 5_000;
const SEARCH_INTERVAL_MS = 500;
const TICK_MS = 100;

const games = new WeakMap<RoomState, Game>();
/** Thèmes déjà tirés dans la salle, oubliés quand une famille est épuisée. */
const usedThemes = new WeakMap<RoomState, Set<string>>();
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
  return shuffle(Object.entries(DRAW).flatMap(([family, count]) => {
    const all = whoThemes[family as keyof typeof DRAW];
    if (all.filter(theme => !used.has(theme)).length < count) all.forEach(theme => used.delete(theme));
    const drawn = shuffle(all.filter(theme => !used.has(theme))).slice(0, count);
    drawn.forEach(theme => used.add(theme));
    return drawn;
  }));
}

function newGame(room: RoomState) {
  clearInterval(games.get(room)?.timer);
  const game: Game = {
    id: ++lastId, phase: 'picking', themes: drawThemes(room), picks: new Map(), order: [], index: -1, guesses: new Map(), results: [], found: new Map(),
  };
  games.set(room, game);
  return game;
}

function gameOf(roomCode?: string) {
  const room = roomModule.Room.get(roomCode);
  return room?.options.whoGame ? { room, game: games.get(room) ?? newGame(room) } : undefined;
}

const isCurrent = (room: RoomState, game: Game) => roomModule.Room.get(room.code) === room && games.get(room) === game;

/** Identique pour tous, admin compris : il peut jouer depuis son téléphone. Rien n'y trahit l'auteur avant la révélation. */
function describe(game: Game) {
  const { id, phase, themes, picks, order, index, guesses, results, running } = game;
  const current = order[index];
  return {
    id,
    phase,
    themes,
    ready: Array.from(picks.keys()).sort((a, b) => a.localeCompare(b)),
    number: index + 1,
    total: order.length,
    track: current?.track,
    answered: guesses.size,
    totalMs: GUESS_MS,
    remainingMs: game.remainingMs === undefined ? undefined : Math.max(0, Math.round(game.remainingMs)),
    running,
    answer: phase === 'revealed' ? { who: current.pseudo, theme: current.theme } : undefined,
    results: phase === 'revealed' ? results : undefined,
  };
}

const publish = (server: Server, room: RoomState, game: Game) => server.to(room.code).emit('who_round', describe(game));

/** Nouveau tirage ; la musique de la partie finie s'arrête. */
function restart(server: Server, room: RoomState, game: Game) {
  if (game.phase === 'revealed') void spotify.pausePlayback(room.code);
  publish(server, room, newGame(room));
}

function reveal(server: Server, room: RoomState, game: Game) {
  clearInterval(game.timer);
  const { pseudo: author, theme } = game.order[game.index];
  game.phase = 'revealed';
  game.remainingMs = game.running = undefined;
  // L'auteur répond pour donner le change : ses réponses ne comptent pas
  game.results = Array.from(game.guesses, ([pseudo, guess]) => ({
    ...guess, pseudo, points: pseudo === author ? 0 : Number(guess.who === author) + Number(guess.theme === theme),
  })).filter(({ pseudo }) => pseudo !== author).sort((a, b) => b.points - a.points);
  for (const { pseudo, points } of game.results) {
    const player = Object.values(room.players).find(candidate => candidate.pseudo === pseudo);
    if (player) player.score = (player.score || 0) + points;
  }
  server.to(room.code).emit('update_players', room.players);
  publish(server, room, game);
  roomModule.Room.persistToRedis(room.code).catch(error => {
    logger.error('WHO_GAME', 'Erreur de persistence Redis', error);
  });
}

/** Lance le morceau suivant, puis le compte à rebours, figé tant que la musique ne joue pas. */
async function playNext(server: Server, room: RoomState, game: Game): Promise<{ success: true } | { error: string }> {
  const order = game.phase === 'picking' ? shuffle(Array.from(game.picks.values())) : game.order;
  const { track, startMs } = order[game.index + 1];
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
  game.guesses = new Map();
  game.results = [];
  game.remainingMs = GUESS_MS;
  const startedAt = Date.now();
  let started = false;
  const held = () => {
    const { playback } = room;
    // Un relevé d'avant le lancement décrit encore le morceau précédent
    if (playback && playback.at >= startedAt && playback.trackId === track.id) started = true;
    if (Date.now() - startedAt > START_TIMEOUT_MS) started = true;
    return room.paused || !started || playback?.playing === false;
  };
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
    if (game.remainingMs <= -LATE_ANSWER_MS) reveal(server, room, game);
  }, TICK_MS);
  return { success: true };
}

async function findChorus(pick: Pick) {
  // Une recherche en échec est déjà journalisée par le service : le morceau part alors du début
  const lines = await trackLines(pick.track, pick.track.durationMs).catch(() => []);
  const start = chorus(lines);
  if (start === undefined) return;
  pick.startMs = Math.max(0, Math.min(lines[start - 1].timeMs - RUN_UP_MS, pick.track.durationMs - MIN_LEFT_MS));
}

/** Pour un écran qui arrive ou revient en cours de partie. */
export function sendWhoRound(socket: Socket, roomCode: string) {
  const { room, game } = gameOf(roomCode) ?? {};
  if (!game) return;
  const pseudo = room.players[socket.id]?.pseudo;
  const pick = game.picks.get(pseudo);
  socket.emit('who_round', {
    ...describe(game),
    mine: { pick: pick && { theme: pick.theme, track: pick.track }, guess: game.guesses.get(pseudo) },
  });
}

export function attachWhoGameHandlers(socket: Socket, server: Server) {
  let lastSearch = 0;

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

  listen('who_search', false, async ({ room, game }, { query }) => {
    if (game.phase !== 'picking') return { error: 'Trop tard, la partie a commencé !' };
    const text = typeof query === 'string' ? query.trim().slice(0, 100) : '';
    if (text.length < 2) return { error: 'Tape au moins deux lettres.' };
    if (Date.now() - lastSearch < SEARCH_INTERVAL_MS) return { error: 'Doucement, réessaie dans un instant.' };
    lastSearch = Date.now();
    const result = await spotify.searchTracks(room.code, text);
    if ('error' in result) {
      return { error: result.error === 'NOT_AUTHENTICATED' ? 'L’admin doit d’abord connecter Spotify.' : 'La recherche Spotify a échoué, réessaie.' };
    }
    for (const track of result.tracks) game.found.set(track.id, track);
    return { tracks: result.tracks };
  });

  listen('who_pick', false, ({ room, game, pseudo }, { theme, trackId }) => {
    const track = game.found.get(trackId);
    if (game.phase !== 'picking') return { error: 'Trop tard, la partie a commencé !' };
    if (!track || !game.themes.includes(theme)) return { error: 'Choisis un thème et un morceau.' };
    // Le même morceau deux fois aurait deux bonnes réponses
    if (Array.from(game.picks.values()).some(pick => pick.pseudo !== pseudo && pick.track.id === trackId)) {
      return { error: 'Quelqu’un a déjà pris ce morceau, trouves-en un autre !' };
    }
    const pick: Pick = { pseudo, theme, track, startMs: 0 };
    game.picks.set(pseudo, pick);
    void findChorus(pick);
    publish(server, room, game);
  });

  listen('who_guess', false, ({ room, game, pseudo }, { who, theme }) => {
    if (game.phase !== 'guessing') return { error: 'Trop tard !' };
    const guess = { ...game.guesses.get(pseudo) };
    if (game.picks.has(who)) guess.who = who;
    if (game.themes.includes(theme)) guess.theme = theme;
    const first = !game.guesses.has(pseudo);
    game.guesses.set(pseudo, guess);
    // Le nombre de réponses seulement : leur contenu reste secret jusqu'à la fin
    if (first) publish(server, room, game);
  });

  // L'étape affichée par l'admin est vérifiée : un double appui ne saute pas la suivante
  listen('who_next', true, async ({ room, game }, { phase, number }) => {
    if (game.busy || phase !== game.phase || number !== game.index + 1) return;
    if (game.phase === 'guessing') return reveal(server, room, game);
    if (game.phase === 'picking' && game.picks.size < MIN_PICKS) return { error: `Il faut au moins ${MIN_PICKS} morceaux.` };
    if (game.phase === 'revealed' && game.index + 1 >= game.order.length) return restart(server, room, game);
    game.busy = true;
    try {
      return await playNext(server, room, game);
    } finally {
      game.busy = false;
    }
  });

  listen('who_themes', true, ({ room, game }) => {
    if (game.busy || game.phase === 'guessing') return { error: 'Impossible pour le moment' };
    restart(server, room, game);
  });
}
