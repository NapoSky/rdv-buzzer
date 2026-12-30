import type { Server, Socket } from 'socket.io';
import roomModule = require('../models/Room');
import logger = require('../utils/logger');
import { currentPlayback, syncedLines, type LyricLine } from './lyricsService';
import type { RoomState, Track } from '../types/game';

/** « Finis les paroles » : une manche Standard où la musique se coupe juste avant une ligne à deviner. */
interface Round {
  track: Track;
  /** `unavailable` : pas de paroles synchronisées, le morceau se joue en manche Standard. */
  phase: 'loading' | 'playing' | 'cut' | 'unavailable';
  lines: LyricLine[];
  index: number;
  timer?: ReturnType<typeof setTimeout>;
}

const FIRST_CUT_MS = 30_000;
// Le temps d'entendre un peu le morceau avant une nouvelle coupure
const RUN_UP_MS = 8_000;
const RESUME_RUN_UP_MS = 5_000;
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

/** Première ligne à deviner à partir de `fromMs` : assez de mots, et une ligne chantée juste avant. */
export function pickLine(lines: LyricLine[], fromMs: number) {
  return lines.findIndex(({ timeMs, text }, index) => {
    const words = wordsOf(text);
    const before = lines[index - 1]?.text;
    return timeMs >= fromMs && !!before && before !== text
      && words.length >= 4 && words.length <= 12 && new Set(words.map(word => word.toLowerCase())).size >= 3;
  });
}

function describe(room: RoomState, round: Round, forAdmin: boolean) {
  const line = round.lines[round.index];
  const shown = line && (forAdmin || round.phase === 'cut');
  return {
    phase: round.phase,
    before: shown ? round.lines[round.index - 1].text : undefined,
    words: shown ? wordsOf(line.text).length : undefined,
    ...(forAdmin && { answer: line?.text, cutAtMs: line?.timeMs, leadMs: cutLead(room) }),
  };
}

function publish(server: Server, room: RoomState, round: Round) {
  if (room.adminId) server.to(room.adminId).emit('lyrics_round', describe(room, round, true));
  server.to(room.code).except(room.adminId ?? []).emit('lyrics_round', describe(room, round, false));
}

function choose(server: Server, room: RoomState, round: Round, ...starts: number[]) {
  const index = starts.map(from => pickLine(round.lines, from)).find(found => found >= 0) ?? -1;
  if (index < 0) return false;
  round.index = index;
  round.phase = 'playing';
  publish(server, room, round);
  return true;
}

function schedule(server: Server, room: RoomState, round: Round) {
  clearTimeout(round.timer);
  const playback = currentPlayback(room);
  if (round.phase !== 'playing' || !playback?.playing) return;

  let delay = round.lines[round.index].timeMs - cutLead(room) - playback.positionMs;
  if (delay < -MISSED_MS) {
    if (!choose(server, room, round, playback.positionMs + RUN_UP_MS)) {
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
    if (!choose(server, room, round, Math.max(FIRST_CUT_MS, soon), soon)) {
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

  socket.on('lyrics_other_line', (data, callback) => {
    const reply = typeof callback === 'function' ? callback : () => {};
    const room = adminRoom(data?.roomCode);
    const round = currentRound(room);
    if (!room || !['playing', 'cut'].includes(round?.phase) || room.firstBuzz || room.trackIsFullyFound) {
      return reply({ error: 'Impossible pour le moment' });
    }
    const position = currentPlayback(room)?.positionMs ?? 0;
    const from = Math.max(round.lines[round.index].timeMs + 1, position + RESUME_RUN_UP_MS);
    if (!choose(server, room, round, from)) return reply({ error: 'Pas d\'autre passage dans ce morceau' });
    schedule(server, room, round);
    reply({ success: true });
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
