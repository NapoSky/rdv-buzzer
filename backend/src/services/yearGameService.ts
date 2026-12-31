import { randomUUID } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import roomModule = require('../models/Room');
import logger = require('../utils/logger');
import { chorus, muteBeforeEnd } from './lyricsGameService';
import { syncedLines, type LyricLine } from './lyricsService';
import { announceTrack, currentPlayback, emitWithTrack } from './musicTrack';
import { releaseYear, type ReleaseYear } from './releaseYearService';
import type { RoomState, Track } from '../types/game';

/** « Quelle année ? » : chacun choisit une année sur son téléphone pendant le refrain, sans buzzer. */
interface Round extends Partial<ReleaseYear> {
  id: string;
  track: Track;
  startYear?: number;
  /** `unavailable` : année introuvable, le morceau se joue en manche Standard tant que l'admin ne la saisit pas. */
  phase: 'loading' | 'playing' | 'revealed' | 'unavailable';
  lines: LyricLine[];
  /** Par pseudo : une reconnexion change l'identifiant du joueur. */
  answers: Map<string, number>;
  results: { pseudo: string; year: number; points: number }[];
  /** Le lecteur est attendu à cette position, au début du refrain. */
  seek?: { positionMs: number; until: number };
  remainingMs?: number;
  running?: boolean;
  timer?: ReturnType<typeof setInterval>;
  nextRequestedAt?: number;
}

export const DEFAULT_ANSWER_S = 15;
const FIRST_YEAR = 1940;
const START_YEAR_MIN = 1970;
const START_YEAR_MAX = 1990;
// À partir de cet écart, plus aucun point
const MAX_GAP = 10;
// Le début de la ligne, avant qu'elle soit chantée
const RUN_UP_MS = 1_000;
const SEEK_TIMEOUT_MS = 5_000;
const SEEK_TOLERANCE_MS = 5_000;
// Une réponse de dernière seconde est encore en route
const LATE_ANSWER_MS = 600;
const TICK_MS = 100;
// Temps laissé après la révélation avant de passer au morceau suivant.
const NEXT_AFTER_REVEAL_MS = 15_000;
const NEXT_COMMAND_COOLDOWN_MS = 3_000;

const rounds = new WeakMap<RoomState, Round>();

function currentRound(room?: RoomState) {
  const round = room && rounds.get(room);
  return round && round.track === room.currentTrack ? round : undefined;
}

const isCurrent = (room: RoomState, round: Round) => currentRound(roomModule.Room.get(room.code)) === round;
const answerMs = ({ options }: RoomState) => (options.yearAnswerSeconds ?? DEFAULT_ANSWER_S) * 1000;
const validYear = (year: unknown): year is number =>
  Number.isInteger(year) && (year as number) >= FIRST_YEAR && (year as number) <= new Date().getFullYear();

function describe(room: RoomState, round: Round, forAdmin: boolean) {
  const revealed = round.phase === 'revealed';
  return {
    id: round.id,
    phase: round.phase,
    startYear: round.startYear,
    totalMs: revealed ? NEXT_AFTER_REVEAL_MS : answerMs(room),
    remainingMs: round.remainingMs === undefined ? undefined : Math.max(0, Math.round(round.remainingMs)),
    running: round.running,
    playing: forAdmin ? currentPlayback(room)?.playing : undefined,
    year: forAdmin || revealed ? round.year : undefined,
    doubtful: forAdmin ? round.doubtful : undefined,
    yearSources: forAdmin ? round.yearSources : undefined,
    results: revealed ? round.results : undefined,
  };
}

function publish(server: Server, room: RoomState, round: Round) {
  if (room.adminId) server.to(room.adminId).emit('year_round', describe(room, round, true));
  // La recherche ne regarde que l'admin : les écrans gardent le morceau précédent
  if (round.phase !== 'loading') server.to(room.code).except(room.adminId ?? []).emit('year_round', describe(room, round, false));
}

const pointsFor = (room: RoomState, gap: number) => Math.round(room.options.pointsCorrect * Math.max(0, 1 - gap / MAX_GAP));

/** Compte les points ; ceux d'une année corrigée après coup sont d'abord repris. */
function score(server: Server, room: RoomState, round: Round) {
  const before = new Map(round.results.map(({ pseudo, points }) => [pseudo, points]));
  round.results = Array.from(round.answers, ([pseudo, year]) => ({ pseudo, year, points: pointsFor(room, Math.abs(year - round.year)) }))
    .sort((a, b) => Math.abs(a.year - round.year) - Math.abs(b.year - round.year));
  for (const { pseudo, points } of round.results) {
    const player = Object.values(room.players).find(candidate => candidate.pseudo === pseudo);
    if (player) player.score = Math.max(0, (player.score || 0) + points - (before.get(pseudo) ?? 0));
  }
  server.to(room.code).emit('update_players', room.players);
  persist(room);
}

function persist(room: RoomState) {
  roomModule.Room.persistToRedis(room.code).catch(error => logger.error('YEAR_GAME', 'Erreur de persistence Redis', error));
}

function stopCountdown(round: Round) {
  clearInterval(round.timer);
  round.timer = undefined;
  round.remainingMs = round.running = undefined;
}

function nextTrack(server: Server, room: RoomState, round: Round) {
  const now = Date.now();
  if (round.nextRequestedAt !== undefined && now - round.nextRequestedAt < NEXT_COMMAND_COOLDOWN_MS) return;
  round.nextRequestedAt = now;
  stopCountdown(round);
  publish(server, room, round);
  server.to(room.adminId).emit('year_next', { roundId: round.id });
}

function startNextCountdown(server: Server, room: RoomState, round: Round) {
  const canAdvance = () => {
    const playback = currentPlayback(room);
    return !!room.adminId && !room.paused && !!playback?.playing && playback.positionMs < playback.durationMs;
  };
  round.remainingMs = NEXT_AFTER_REVEAL_MS;
  round.running = canAdvance();
  let last = Date.now();
  round.timer = setInterval(() => {
    if (!isCurrent(room, round)) return stopCountdown(round);
    const now = Date.now();
    if (round.running) round.remainingMs = Math.max(0, round.remainingMs - (now - last));
    last = now;
    const running = canAdvance();
    if (running && round.remainingMs === 0) return nextTrack(server, room, round);
    if (round.running !== running) {
      round.running = running;
      publish(server, room, round);
    }
  }, TICK_MS);
}

function reveal(server: Server, room: RoomState, round: Round) {
  stopCountdown(round);
  round.phase = 'revealed';
  for (const { pseudo, isAdmin, disconnected } of Object.values(room.players)) {
    if (!isAdmin && !disconnected && !round.answers.has(pseudo)) {
      round.answers.set(pseudo, round.startYear);
    }
  }
  score(server, room, round);
  if (room.options.yearAutoNext !== false) startNextCountdown(server, room, round);
  publish(server, room, round);
  // L'artiste et le titre se dévoilent avec l'année
  roomModule.Room.updateTrackFoundStatus(room.code, true, true);
  emitWithTrack(server, room.code, 'judge_answer', trackInfo => ({ trackInfo, artistFound: true, titleFound: true }));
}

/** La page de l'admin replace le lecteur, et ne rend le son coupé qu'à ce moment-là. */
function place(server: Server, room: RoomState, positionMs: number) {
  if (room.adminId) server.to(room.adminId).emit('lyrics_seek', { positionMs });
}

/** Compte à rebours, figé tant que la musique ne joue pas ou n'a pas rejoint le refrain. */
function begin(server: Server, room: RoomState, round: Round, fallbackMs?: number) {
  const start = chorus(round.lines);
  const positionMs = start === undefined ? fallbackMs : Math.max(0, round.lines[start - 1].timeMs - RUN_UP_MS);
  if (positionMs !== undefined) {
    round.seek = { positionMs, until: Date.now() + SEEK_TIMEOUT_MS };
    place(server, room, positionMs);
  }
  const held = () => {
    const playback = currentPlayback(room);
    if (room.paused || !playback?.playing) return true;
    if (round.seek && (Date.now() > round.seek.until || Math.abs(playback.positionMs - round.seek.positionMs) < SEEK_TOLERANCE_MS)) round.seek = undefined;
    return !!round.seek;
  };
  // Le tirage est indépendant de l'année du morceau.
  round.startYear = START_YEAR_MIN + Math.floor(Math.random() * (START_YEAR_MAX - START_YEAR_MIN + 1));
  round.phase = 'playing';
  round.remainingMs = answerMs(room);
  round.running = !held();
  publish(server, room, round);

  let last = Date.now();
  round.timer = setInterval(() => {
    if (!isCurrent(room, round)) return clearInterval(round.timer);
    const now = Date.now();
    if (round.running) round.remainingMs -= now - last;
    last = now;
    if (held() === round.running) {
      round.running = !round.running;
      publish(server, room, round);
    }
    if (round.remainingMs <= -LATE_ANSWER_MS) reveal(server, room, round);
  }, TICK_MS);
}

/** À appeler à chaque relevé de la position du lecteur. */
export async function followYearRound(server: Server, roomCode: string) {
  const room = roomModule.Room.get(roomCode);
  if (!room?.options.yearGame || !currentPlayback(room)?.durationMs) return;
  muteBeforeEnd(server, room);
  if (currentRound(room)) return;

  clearInterval(rounds.get(room)?.timer);
  const round: Round = {
    id: randomUUID(), track: room.currentTrack, phase: 'loading', lines: [], answers: new Map(), results: [],
  };
  rounds.set(room, round);
  publish(server, room, round);
  // Une recherche en échec est déjà journalisée par les services
  const [found, lines] = await Promise.all([releaseYear(round.track), syncedLines(room).catch(() => [])]);
  if (!isCurrent(room, round)) return;
  round.lines = lines;
  // L'admin a pu la saisir pendant la recherche
  if (round.year === undefined && validYear(found?.year)) Object.assign(round, found);
  round.track.given = round.year !== undefined;
  announceTrack(server, room.code);
  if (round.year !== undefined) return begin(server, room, round, 0);
  round.phase = 'unavailable';
  publish(server, room, round);
  place(server, room, 0);
}

/** Pas de buzzer dans ce mode, sauf pour un morceau joué en manche Standard. */
export const buzzerReplaced = (room: RoomState) =>
  !!room.options.yearGame && !!room.currentTrack && currentRound(room)?.phase !== 'unavailable';

/** Paroles qui accompagnent le compte à rebours : elles ne donnent pas l'année. */
export function yearLines(room: RoomState) {
  const round = currentRound(room);
  return room.options.yearGame && round?.phase === 'playing' && round.lines.length ? round.lines : null;
}

/** Pour un écran qui arrive ou revient en cours de manche. */
export function sendYearRound(socket: Socket, roomCode: string) {
  const room = roomModule.Room.get(roomCode);
  const round = currentRound(room);
  if (!round) return;
  socket.emit('year_round', { ...describe(room, round, room.adminId === socket.id), mine: round.answers.get(room.players[socket.id]?.pseudo) });
}

export function attachYearGameHandlers(socket: Socket, server: Server) {
  const find = (roomCode: string) => {
    const room = roomModule.Room.get(roomCode);
    return { room, round: room?.options.yearGame ? currentRound(room) : undefined };
  };

  socket.on('year_answer', (data, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const { room, round } = find(data?.roomCode);
    const player = room?.players[socket.id];
    if (!player || player.isAdmin || round?.phase !== 'playing' || round.id !== data.roundId || !validYear(data.year)) {
      return reply({ error: 'Réponse non enregistrée' });
    }
    // Ce que chacun a choisi reste secret jusqu'à la fin
    round.answers.set(player.pseudo, data.year);
    reply({ success: true });
  });

  // Saisir une année introuvable, ou corriger une erreur, même après la révélation
  socket.on('year_set', (data, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const { room, round } = find(data?.roomCode);
    if (!round || room.adminId !== socket.id) return reply({ error: 'Impossible pour le moment' });
    if (!validYear(data.year)) return reply({ error: `Année attendue entre ${FIRST_YEAR} et ${new Date().getFullYear()}` });
    if (round.phase === 'unavailable' && (room.firstBuzz || room.trackIsFullyFound)) return reply({ error: 'La manche est déjà jouée' });
    round.year = data.year;
    round.doubtful = false;
    delete round.yearSources;
    if (round.phase === 'unavailable') {
      // L'année est connue : ce n'est plus le morceau qu'on cherche
      round.track.given = true;
      emitWithTrack(server, room.code, 'judge_answer', trackInfo => ({ trackInfo, artistFound: false, titleFound: false }));
      begin(server, room, round);
    } else {
      if (round.phase === 'revealed') score(server, room, round);
      publish(server, room, round);
    }
    reply({ success: true });
  });

  socket.on('year_reveal', (data) => {
    const { room, round } = find(data?.roomCode);
    if (round?.phase === 'playing' && room.adminId === socket.id) reveal(server, room, round);
  });

  socket.on('set_year_auto_next', (data) => {
    const { room, round } = find(data?.roomCode);
    if (!room?.options.yearGame || room.adminId !== socket.id || typeof data.enabled !== 'boolean') return;
    room.options.yearAutoNext = data.enabled;
    server.to(room.code).emit('room_options_updated', room.options);
    persist(room);
    if (!data.enabled && round?.phase === 'revealed' && round.remainingMs !== undefined) {
      stopCountdown(round);
      publish(server, room, round);
    }
  });

  socket.on('year_stay', (data) => {
    const { room, round } = find(data?.roomCode);
    if (round?.phase !== 'revealed' || round.id !== data.roundId || room.adminId !== socket.id) return;
    stopCountdown(round);
    publish(server, room, round);
  });

  socket.on('year_next', (data) => {
    const { room, round } = find(data?.roomCode);
    if (round?.phase === 'revealed' && round.id === data.roundId && room.adminId === socket.id) nextTrack(server, room, round);
  });
}
