import type { Server, Socket } from 'socket.io';
import roomModule = require('../models/Room');
import logger = require('../utils/logger');
import { currentPlayback, normalize, syncedLines, type LyricLine } from './lyricsService';
import type { RoomState, Track } from '../types/game';

/** « Finis les paroles » : une manche Standard où la musique se coupe juste avant une ligne à deviner. */
interface Round {
  track: Track;
  /** `unavailable` : pas de paroles synchronisées, le morceau se joue en manche Standard. */
  phase: 'loading' | 'playing' | 'cut' | 'unavailable';
  lines: LyricLine[];
  index: number;
  /** Passage choisi par l'admin : le lecteur est attendu à cette position. */
  seek?: { positionMs: number; until: number };
  timer?: ReturnType<typeof setTimeout>;
}

// Sans refrain reconnu
const FIRST_CUT_MS = 30_000;
const LATEST_CHORUS = 0.6;
// Le temps d'entendre un peu le morceau avant une coupure
const RUN_UP_MS = 8_000;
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
export function chorus(lines: LyricLine[], fromMs = 0) {
  const counts = new Map<string, number>();
  for (const { text } of lines) counts.set(normalize(text), (counts.get(normalize(text)) ?? 0) + 1);
  // Une phrase répétée seulement à la fin ferait attendre presque tout le morceau
  const latest = lines.at(-1)?.timeMs * LATEST_CHORUS;
  let best: number | undefined;
  let most = 1;
  for (const index of passages(lines)) {
    if (lines[index].timeMs < fromMs || lines[index].timeMs > latest) continue;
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
  const shown = line && (forAdmin || round.phase === 'cut');
  return {
    phase: round.phase,
    before: shown ? round.lines[round.index - 1].text : undefined,
    words: shown ? wordsOf(line.text).length : undefined,
    ...(forAdmin && { answer: line?.text, cutAtMs: line?.timeMs, leadMs: cutLead(room),
      hasPrevious: choices[0] < round.index, hasNext: choices.at(-1) > round.index }),
  };
}

function publish(server: Server, room: RoomState, round: Round) {
  if (room.adminId) server.to(room.adminId).emit('lyrics_round', describe(room, round, true));
  server.to(room.code).except(room.adminId ?? []).emit('lyrics_round', describe(room, round, false));
}

function choose(server: Server, room: RoomState, round: Round, index?: number) {
  if (index === undefined) return false;
  round.index = index;
  round.phase = 'playing';
  round.seek = undefined;
  publish(server, room, round);
  return true;
}

const passageFrom = ({ lines }: Round, fromMs: number) => passages(lines).find(index => lines[index].timeMs >= fromMs);

/** Passage proposé d'office : le refrain, sinon une ligne après un début de morceau. */
const defaultPassage = (round: Round, fromMs: number) => chorus(round.lines, fromMs)
  ?? passageFrom(round, Math.max(FIRST_CUT_MS, fromMs)) ?? passageFrom(round, fromMs);

function schedule(server: Server, room: RoomState, round: Round) {
  clearTimeout(round.timer);
  const playback = currentPlayback(room);
  if (round.phase !== 'playing' || !playback?.playing) return;
  if (round.seek && Date.now() < round.seek.until && Math.abs(playback.positionMs - round.seek.positionMs) >= RUN_UP_MS) return;

  let delay = round.lines[round.index].timeMs - cutLead(room) - playback.positionMs;
  if (delay < -MISSED_MS) {
    if (!choose(server, room, round, defaultPassage(round, playback.positionMs + RUN_UP_MS))) {
      round.phase = 'unavailable';
      return publish(server, room, round);
    }
    delay = round.lines[round.index].timeMs - cutLead(room) - playback.positionMs;
  }
  round.timer = setTimeout(() => {
    // Morceau changé, salle fermée, ou réponse déjà dévoilée par l'admin
    if (currentRound(roomModule.Room.get(room.code)) !== round || room.trackIsFullyFound) return;
    round.phase = 'cut';
    publish(server, room, round);
    // La page de l'admin pilote la lecture, comme pour un buzz
    if (room.adminId) server.to(room.adminId).emit('lyrics_cut');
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
    const soon = (currentPlayback(room)?.positionMs ?? 0) + RUN_UP_MS;
    if (!choose(server, room, round, defaultPassage(round, soon))) {
      round.phase = 'unavailable';
      publish(server, room, round);
    }
  }
  schedule(server, room, round);
}

/** Tant que la musique n'est pas coupée, il n'y a rien à répondre. */
export function waitingForCut(room: RoomState) {
  if (!room.options.lyricsGame || !room.currentTrack) return false;
  const phase = currentRound(room)?.phase ?? 'loading';
  return phase === 'loading' || phase === 'playing';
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
    if (!room || !['playing', 'cut'].includes(round?.phase) || room.firstBuzz || room.trackIsFullyFound) {
      return reply({ error: 'Impossible pour le moment' });
    }
    const choices = passages(round.lines);
    const index = data.direction === 'previous'
      ? choices.filter(choice => choice < round.index).at(-1)
      : choices.find(choice => choice > round.index);
    if (index === undefined) return reply({ error: 'Pas d\'autre passage de ce côté' });
    clearTimeout(round.timer);
    choose(server, room, round, index);
    const positionMs = Math.max(0, round.lines[index].timeMs - RUN_UP_MS);
    round.seek = { positionMs, until: Date.now() + SEEK_TIMEOUT_MS };
    reply({ success: true, positionMs });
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
