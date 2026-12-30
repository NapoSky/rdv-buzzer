import type { Server, Socket } from 'socket.io';
import roomModule = require('../models/Room');
import logger = require('../utils/logger');
import { currentPlayback, normalize, syncedLines, type LyricLine } from './lyricsService';
import type { RoomState, Track } from '../types/game';

/** « Finis les paroles » : une manche Standard où la musique se coupe juste avant une ligne à deviner. */
interface Round {
  track: Track;
  /**
   * `choose` : pas de refrain reconnu, l'admin choisit le passage.
   * `unavailable` : pas de paroles synchronisées, le morceau se joue en manche Standard.
   */
  phase: 'loading' | 'choose' | 'playing' | 'cut' | 'revealed' | 'unavailable';
  lines: LyricLine[];
  index: number;
  /** Le lecteur est attendu à cette position, juste avant le passage. */
  seek?: { positionMs: number; until: number };
  timer?: ReturnType<typeof setTimeout>;
  /** Temps restant pour buzzer (`cut`) ou avant le morceau suivant (`revealed`). */
  remainingMs?: number;
  running?: boolean;
}

const LATEST_CHORUS = 0.6;
// Le temps d'entendre un peu le morceau avant une coupure
const RUN_UP_MS = 15_000;
const ANSWER_MS = 10_000;
// Un buzz de dernière seconde est encore en route ou en arbitrage
const LATE_BUZZ_MS = 600;
// Après une mauvaise réponse, le temps que les autres réagissent
const MIN_ANSWER_MS = 3_000;
const AFTER_REVEAL_MS = 15_000;
const TICK_MS = 100;
// Des relevés de l'ancienne position arrivent encore pendant que le lecteur se déplace
const SEEK_TIMEOUT_MS = 5_000;
// Au-delà, la ligne a déjà été entendue : on en prend une autre
const MISSED_MS = 1_500;
const MAX_LEAD_MS = 3_000;

const rounds = new WeakMap<RoomState, Round>();

function currentRound(room?: RoomState) {
  const round = room && rounds.get(room);
  return round && round.track === room.currentTrack ? round : undefined;
}

// L'ordre de pause passe par internet pour Spotify, le lecteur YouTube est dans la page de l'admin
const cutLead = ({ options }: RoomState) => options.lyricsCutLeadMs ?? (options.musicProvider === 'youtube' ? 200 : 600);

const wordsOf = (text: string) => text.split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word));

/** Lignes que l'on peut deviner : assez de mots, une ligne chantée juste avant, et jamais entendues plus tôt. */
export function passages(lines: LyricLine[]) {
  const heard = new Set<string>();
  return lines.flatMap(({ text }, index) => {
    const line = normalize(text);
    const words = wordsOf(text);
    const known = heard.has(line);
    heard.add(line);
    return lines[index - 1]?.text && !known && words.length >= 4 && words.length <= 12 && new Set(line.split(' ')).size >= 3 ? [index] : [];
  });
}

/** Refrain : le passage qui revient le plus, avec la ligne qui le précède, à sa première apparition. */
export function chorus(lines: LyricLine[]) {
  const counts = new Map<string, number>();
  for (const { text } of lines) counts.set(normalize(text), (counts.get(normalize(text)) ?? 0) + 1);
  // Une phrase répétée seulement à la fin n'est pas un refrain
  const latest = lines.at(-1)?.timeMs * LATEST_CHORUS;
  let best: number | undefined;
  let most = 1;
  for (const index of passages(lines)) {
    if (lines[index].timeMs > latest) continue;
    const repeats = Math.min(counts.get(normalize(lines[index].text)), counts.get(normalize(lines[index - 1].text)));
    if (repeats > most) [best, most] = [index, repeats];
  }
  return best;
}

/** Paroles pour la vue spectateur : la ligne à deviner n'est qu'un nombre de mots, et rien ne sort au-delà. */
export function maskedLines(room: RoomState): LyricLine[] | null {
  const round = currentRound(room);
  if (!room.options.lyricsGame || (round?.phase !== 'playing' && round?.phase !== 'cut')) return null;
  const { timeMs, text } = round.lines[round.index];
  return [...round.lines.slice(0, round.index), { timeMs, text: '', masked: wordsOf(text).length }];
}

function describe(room: RoomState, round: Round, forAdmin: boolean) {
  const line = round.lines[round.index];
  const choices = forAdmin ? passages(round.lines) : [];
  const revealed = round.phase === 'revealed';
  const shown = line && (forAdmin || round.phase === 'cut' || revealed);
  return {
    phase: round.phase,
    before: shown ? round.lines[round.index - 1].text : undefined,
    words: shown ? wordsOf(line.text).length : undefined,
    answer: forAdmin || revealed ? line?.text : undefined,
    remainingMs: round.remainingMs === undefined ? undefined : Math.max(0, Math.round(round.remainingMs)),
    running: round.running,
    ...(forAdmin && { cutAtMs: line?.timeMs, leadMs: cutLead(room),
      hasPrevious: choices[0] < round.index, hasNext: choices.at(-1) > round.index }),
  };
}

function publish(server: Server, room: RoomState, round: Round) {
  if (room.adminId) server.to(room.adminId).emit('lyrics_round', describe(room, round, true));
  server.to(room.code).except(room.adminId ?? []).emit('lyrics_round', describe(room, round, false));
}

function setPhase(server: Server, room: RoomState, round: Round, phase: Round['phase']) {
  clearTimeout(round.timer);
  round.phase = phase;
  round.remainingMs = round.running = undefined;
  publish(server, room, round);
}

/** Prépare un passage, et donne la position où placer le lecteur. */
function choose(server: Server, room: RoomState, round: Round, index: number) {
  round.index = index;
  const positionMs = Math.max(0, round.lines[index].timeMs - RUN_UP_MS);
  round.seek = { positionMs, until: Date.now() + SEEK_TIMEOUT_MS };
  setPhase(server, room, round, 'playing');
  return positionMs;
}

const isCurrent = (room: RoomState, round: Round) => currentRound(roomModule.Room.get(room.code)) === round;

/** La page de l'admin pilote la lecture et les révélations, comme pour un buzz. */
const askAdmin = (server: Server, room: RoomState, event: string, data?: object) => {
  if (room.adminId) server.to(room.adminId).emit(event, data);
};

/** Compte à rebours, figé tant qu'un joueur a la main ou que la partie est en pause. */
function countDown(server: Server, room: RoomState, round: Round, phase: 'cut' | 'revealed') {
  clearTimeout(round.timer);
  const held = () => room.paused || !!room.firstBuzz || room.judgmentInProgress;
  // Sans enchaînement automatique, l'admin lance lui-même le morceau suivant
  const manual = () => phase === 'revealed' && room.options.lyricsAutoNext === false;
  if (manual()) return setPhase(server, room, round, phase);
  round.phase = phase;
  round.remainingMs = phase === 'cut' ? ANSWER_MS : AFTER_REVEAL_MS;
  round.running = !held();
  publish(server, room, round);

  let last = Date.now();
  round.timer = setInterval(() => {
    if (!isCurrent(room, round)) return clearTimeout(round.timer);
    if (phase === 'cut' && room.trackIsFullyFound) return countDown(server, room, round, 'revealed');

    if (manual()) return setPhase(server, room, round, phase);

    const now = Date.now();
    if (round.running) round.remainingMs -= now - last;
    last = now;
    if (held() === round.running) {
      round.running = !round.running;
      if (round.running && phase === 'cut') round.remainingMs = Math.max(round.remainingMs, MIN_ANSWER_MS);
      publish(server, room, round);
    }
    if (!round.running) return;
    if (phase === 'revealed' && round.remainingMs <= 0) {
      setPhase(server, room, round, 'revealed');
      askAdmin(server, room, 'lyrics_next');
    } else if (phase === 'cut' && round.remainingMs <= -LATE_BUZZ_MS) {
      // Redemandé jusqu'à la révélation : la page de l'admin peut être en train de se reconnecter
      round.remainingMs = 0;
      askAdmin(server, room, 'lyrics_reveal');
    }
  }, TICK_MS);
}

function schedule(server: Server, room: RoomState, round: Round) {
  if (round.phase !== 'playing') return;
  clearTimeout(round.timer);
  const playback = currentPlayback(room);
  if (!playback?.playing) return;
  if (round.seek && Date.now() < round.seek.until && Math.abs(playback.positionMs - round.seek.positionMs) >= RUN_UP_MS) return;

  let delay = round.lines[round.index].timeMs - cutLead(room) - playback.positionMs;
  if (delay < -MISSED_MS) {
    const next = passages(round.lines).find(index => round.lines[index].timeMs >= playback.positionMs + MISSED_MS);
    if (next === undefined) return setPhase(server, room, round, 'choose');
    round.index = next;
    round.seek = undefined;
    publish(server, room, round);
    delay = round.lines[round.index].timeMs - cutLead(room) - playback.positionMs;
  }
  round.timer = setTimeout(() => {
    // Morceau changé, salle fermée, ou réponse déjà dévoilée par l'admin
    if (!isCurrent(room, round) || room.trackIsFullyFound) return;
    countDown(server, room, round, 'cut');
    askAdmin(server, room, 'lyrics_cut');
  }, Math.max(0, delay));
}

/** À appeler à chaque relevé de la position du lecteur. */
export async function followPlayback(server: Server, roomCode: string) {
  const room = roomModule.Room.get(roomCode);
  if (!room?.options.lyricsGame || !currentPlayback(room)?.durationMs) return;

  let round = currentRound(room);
  if (!round) {
    clearTimeout(rounds.get(room)?.timer);
    round = { track: room.currentTrack, phase: 'loading', lines: [], index: -1 };
    rounds.set(room, round);
    publish(server, room, round);
    // Une recherche en échec est déjà journalisée par le service
    round.lines = await syncedLines(room).catch(() => []);
    if (currentRound(room) !== round) return;
    if (!passages(round.lines).length) return setPhase(server, room, round, 'unavailable');
    const start = chorus(round.lines);
    if (start === undefined) return setPhase(server, room, round, 'choose');
    askAdmin(server, room, 'lyrics_seek', { positionMs: choose(server, room, round, start) });
  }
  schedule(server, room, round);
}

/** Le buzzer n'est ouvert que pendant le compte à rebours qui suit la coupure. */
export function buzzerClosed(room: RoomState) {
  if (!room.options.lyricsGame || !room.currentTrack) return false;
  const round = currentRound(room);
  if (round?.phase === 'cut') return round.running && round.remainingMs <= 0;
  return round?.phase !== 'unavailable' && round?.phase !== 'revealed';
}

/** Pour un écran qui arrive ou revient en cours de manche. */
export function sendRound(socket: Socket, roomCode: string) {
  const room = roomModule.Room.get(roomCode);
  const round = currentRound(room);
  if (round) socket.emit('lyrics_round', describe(room, round, room.adminId === socket.id));
}

export function attachLyricsGameHandlers(socket: Socket, server: Server) {
  const adminRoom = (roomCode: string) => {
    const room = roomModule.Room.get(roomCode);
    return room?.adminId === socket.id && room.options.lyricsGame ? room : null;
  };

  // La réponse dit où replacer le lecteur, que la page de l'admin pilote
  socket.on('lyrics_passage', (data, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const room = adminRoom(data?.roomCode);
    const round = currentRound(room);
    if (!room || !['choose', 'playing', 'cut'].includes(round?.phase) || room.firstBuzz || room.trackIsFullyFound) {
      return reply({ error: 'Impossible pour le moment' });
    }
    const choices = passages(round.lines);
    const index = data.direction === 'previous'
      ? choices.filter(choice => choice < round.index).at(-1)
      : choices.find(choice => choice > round.index);
    if (index === undefined) return reply({ error: 'Pas d\'autre passage de ce côté' });
    reply({ success: true, positionMs: choose(server, room, round, index) });
  });

  // Rester sur le morceau au lieu d'enchaîner
  socket.on('lyrics_stay', (data) => {
    const room = adminRoom(data?.roomCode);
    const round = currentRound(room);
    if (round?.phase === 'revealed') setPhase(server, room, round, 'revealed');
  });

  socket.on('lyrics_cut_lead', (data) => {
    const room = adminRoom(data?.roomCode);
    if (!room || !Number.isFinite(data.leadMs)) return;
    room.options.lyricsCutLeadMs = Math.min(MAX_LEAD_MS, Math.max(0, Math.round(data.leadMs)));
    server.to(room.code).emit('room_options_updated', room.options);
    const round = currentRound(room);
    if (round) {
      publish(server, room, round);
      schedule(server, room, round);
    }
    roomModule.Room.persistToRedis(room.code).catch(error => {
      logger.error('LYRICS_GAME', 'Erreur de persistence Redis', error);
    });
  });
}
