import type { Server, Socket } from 'socket.io';
import roomModule = require('../models/Room');
import logger = require('../utils/logger');
import { normalize, syncedLines, type LyricLine } from './lyricsService';
import { announceTrack, currentPlayback, emitWithTrack } from './musicTrack';
import type { RoomState, Track } from '../types/game';

/** « Finis les paroles » : une manche Standard où la musique se coupe juste avant une ligne à deviner. */
interface Round {
  track: Track;
  /**
   * `skip` : aucun passage automatique retenu, on passe au morceau suivant.
   * `choose` : l'admin choisit le passage.
   * `listening` : la musique défile en attendant le prochain passage après une pause.
   * `unavailable` : pas de paroles synchronisées, le morceau se joue en manche Standard.
   */
  phase: 'loading' | 'skip' | 'choose' | 'listening' | 'playing' | 'cut' | 'revealed' | 'unavailable';
  lines: LyricLine[];
  index: number;
  /** Le lecteur est attendu à cette position, juste avant le passage. */
  seek?: { positionMs: number; until: number };
  timer?: ReturnType<typeof setTimeout>;
  /** Temps restant pour buzzer (`cut`) ou avant le morceau suivant (`revealed`). */
  remainingMs?: number;
  running?: boolean;
  /** Un joueur a chanté juste. */
  solved?: boolean;
  /** Personne n'a trouvé : passage suivant du morceau, et position où le rouvrir. */
  next?: { index: number; fromMs: number };
  askedSkip?: boolean;
}

const LATEST_CHORUS = 0.6;
const LATEST_VERSE = 0.6;
const MAX_VERSE_LINE_GAP_MS = 6_000;
// Le temps d'entendre un peu le morceau avant une coupure
const RUN_UP_MS = 15_000;
// Un buzz de dernière seconde est encore en route ou en arbitrage
const LATE_BUZZ_MS = 600;
// Après une mauvaise réponse, le temps que les autres réagissent
const MIN_ANSWER_MS = 3_000;
// Personne n'a trouvé : la réponse reste affichée, puis il faut un peu d'élan avant le trou suivant
const ANSWER_SHOWN_MS = 8_000;
const MIN_AHEAD_MS = 4_000;
// Anticipe le prochain relevé du lecteur sans atteindre le prochain trou à la reprise.
const LISTENING_LYRICS_LOOKAHEAD_MS = 2_000;
// Une playlist sans passage jouable automatiquement ne doit pas défiler sans fin
const MAX_SKIPPED_IN_A_ROW = 5;
const TICK_MS = 100;
// La fin du morceau est guettée entre deux relevés de position, puis le son coupé juste avant
const END_WATCH_MS = 4_000;
const MUTE_BEFORE_END_MS = 1_000;
// Des relevés de l'ancienne position arrivent encore pendant que le lecteur se déplace
const SEEK_TIMEOUT_MS = 5_000;
// Au-delà, la ligne a déjà été entendue : on en prend une autre
const MISSED_MS = 1_500;
const MAX_LEAD_MS = 3_000;

const rounds = new WeakMap<RoomState, Round>();
const skipped = new WeakMap<RoomState, number>();

const answerMs = ({ options }: RoomState) => (options.lyricsAnswerDelay ?? 10) * 1000;
const nextMs = ({ options }: RoomState) => (options.lyricsNextDelay ?? 15) * 1000;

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

function verse(lines: LyricLine[], choices: number[]) {
  const isSung = (line?: LyricLine) => !!line && Number.isFinite(line.timeMs) && !!normalize(line.text);
  const sung = lines.filter(isSung);
  if (!sung.length) return undefined;

  const firstMs = sung[0].timeMs;
  const earliest = firstMs + RUN_UP_MS;
  const latest = firstMs + (sung.at(-1).timeMs - firstMs) * LATEST_VERSE;

  return choices.find(index => {
    const { timeMs } = lines[index];
    const previous = lines[index - 1];
    const leadIn = lines[index - 2];
    if (timeMs < earliest || timeMs > latest || !isSung(previous) || !isSung(leadIn)) return false;

    const firstGap = previous.timeMs - leadIn.timeMs;
    const secondGap = timeMs - previous.timeMs;
    return firstGap > 0 && firstGap <= MAX_VERSE_LINE_GAP_MS && secondGap > 0 && secondGap <= MAX_VERSE_LINE_GAP_MS;
  });
}

/** Paroles de la vue spectateur, limitées au passage audible ou au prochain trou. */
export function visibleLyricsLines(room: RoomState): LyricLine[] | null {
  const round = currentRound(room);
  if (!room.options.lyricsGame || !round) return null;
  if (room.paused || round.phase === 'listening') {
    const playback = currentPlayback(room);
    if (!playback || !round.lines.length) return null;
    const visibleUntil = playback.positionMs + LISTENING_LYRICS_LOOKAHEAD_MS;
    return round.lines.filter(line => line.timeMs <= visibleUntil);
  }
  if (room.trackIsFullyFound || (round.phase !== 'playing' && round.phase !== 'cut')) return null;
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
    totalMs: round.phase === 'cut' ? answerMs(room) : undefined,
    again: revealed ? !!round.next : undefined,
    ...(forAdmin && { cutAtMs: line?.timeMs, leadMs: cutLead(room), playing: currentPlayback(room)?.playing,
      hasPrevious: choices[0] < round.index, hasNext: choices.at(-1) > round.index }),
  };
}

function publish(server: Server, room: RoomState, round: Round) {
  if (room.adminId) server.to(room.adminId).emit('lyrics_round', describe(room, round, true));
  // La recherche des paroles ne regarde que l'admin : les écrans gardent le morceau précédent
  if (round.phase !== 'loading') server.to(room.code).except(room.adminId ?? []).emit('lyrics_round', describe(room, round, false));
}

function setPhase(server: Server, room: RoomState, round: Round, phase: Round['phase']) {
  clearTimeout(round.timer);
  if (phase !== 'revealed') delete room.lastJudgment;
  round.phase = phase;
  round.remainingMs = round.running = undefined;
  publish(server, room, round);
}

/** Prépare un passage, et donne la position où placer le lecteur. */
function choose(server: Server, room: RoomState, round: Round, index: number) {
  round.index = index;
  round.solved = false;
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
function countDown(server: Server, room: RoomState, round: Round, phase: 'cut' | 'revealed', remainingMs?: number) {
  clearTimeout(round.timer);
  const held = () => room.paused || !!room.firstBuzz || room.judgmentInProgress;
  // Sans enchaînement automatique, l'admin lance lui-même le morceau suivant
  const manual = () => phase === 'revealed' && room.options.lyricsAutoNext === false;
  if (manual()) return setPhase(server, room, round, phase);
  round.phase = phase;
  round.remainingMs = remainingMs ?? (phase === 'cut' ? answerMs(room) : nextMs(room));
  round.running = !held();
  publish(server, room, round);

  let last = Date.now();
  round.timer = setInterval(() => {
    if (!isCurrent(room, round)) return clearTimeout(round.timer);
    if (phase === 'cut' && room.trackIsFullyFound) {
      return round.solved ? countDown(server, room, round, 'revealed') : carryOn(server, room, round);
    }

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

/** Personne n'a trouvé : la musique continue jusqu'à un autre passage, et seul l'admin change de morceau. */
function carryOn(server: Server, room: RoomState, round: Round) {
  const fromMs = Math.max(round.lines[round.index].timeMs, currentPlayback(room)?.positionMs ?? 0) + ANSWER_SHOWN_MS;
  const index = passages(round.lines).find(choice => choice > round.index && round.lines[choice].timeMs >= fromMs + MIN_AHEAD_MS);
  round.next = index === undefined ? undefined : { index, fromMs };
  setPhase(server, room, round, 'revealed');
}

/** Masque à nouveau la réponse et rouvre les buzzers, pour un autre trou dans le même morceau. */
function reopen(server: Server, room: RoomState, round: Round, index: number) {
  const { Room } = roomModule;
  Room.updateTrackFoundStatus(room.code, false, false);
  Room.clearBuzz(room.code);
  for (const player of Object.values(room.players)) {
    player.buzzed = false;
    delete player.penalty;
  }
  emitWithTrack(server, room.code, 'judge_answer', trackInfo => ({ trackInfo, artistFound: false, titleFound: false }));
  server.to(room.code).emit('update_players', room.players);
  server.to(room.code).emit('reset_buzzer');

  round.index = index;
  round.solved = false;
  round.next = round.seek = undefined;
  setPhase(server, room, round, 'playing');
}

function schedule(server: Server, room: RoomState, round: Round) {
  if (room.paused) return;
  if (round.phase === 'skip' && !round.askedSkip) {
    round.askedSkip = true;
    askAdmin(server, room, 'lyrics_next');
  }
  if (round.phase === 'revealed' && round.next) {
    const playback = currentPlayback(room);
    if (playback?.playing && playback.positionMs >= round.next.fromMs) reopen(server, room, round, round.next.index);
  }
  if (round.phase === 'listening') {
    const playback = currentPlayback(room);
    if (!playback?.playing) return;
    const earliest = playback.positionMs + MIN_AHEAD_MS + cutLead(room);
    const index = passages(round.lines).find(choice => round.lines[choice].timeMs >= earliest);
    if (index !== undefined) reopen(server, room, round, index);
  }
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
    if (!isCurrent(room, round) || room.paused || room.trackIsFullyFound) return;
    countDown(server, room, round, 'cut');
    askAdmin(server, room, 'lyrics_cut');
  }, Math.max(0, delay));
}

/** En pause, laisse défiler la musique. À la reprise, place la coupure depuis la position courante. */
export function updateLyricsPause(server: Server, room: RoomState) {
  if (!room.options.lyricsGame) return false;
  if (room.paused) clearTimeout(endings.get(room));

  const round = currentRound(room);
  if (!round) {
    if (room.paused) askAdmin(server, room, 'lyrics_continue', { resume: false });
    return false;
  }
  if (!room.paused) {
    schedule(server, room, round);
    return false;
  }
  if (round.phase === 'listening' || round.phase === 'unavailable') return false;

  const resume = round.phase === 'cut' && !room.trackIsFullyFound;
  round.index = -1;
  round.next = round.seek = undefined;
  setPhase(server, room, round, 'listening');
  askAdmin(server, room, 'lyrics_continue', { resume });
  return resume;
}

/** À appeler à chaque relevé de la position du lecteur. */
export async function followPlayback(server: Server, roomCode: string) {
  const room = roomModule.Room.get(roomCode);
  if (!room?.options.lyricsGame || !currentPlayback(room)?.durationMs) return;

  let round = currentRound(room);
  if (!round) {
    const previous = rounds.get(room);
    clearTimeout(previous?.timer);
    const listening = room.paused || previous?.phase === 'listening';
    round = { track: room.currentTrack, phase: listening ? 'listening' : 'loading', lines: [], index: -1 };
    rounds.set(room, round);
    if (!listening) publish(server, room, round);
    // Une recherche en échec est déjà journalisée par le service
    round.lines = await syncedLines(room).catch(() => []);
    if (currentRound(room) !== round) return;
    room.currentTrack.given = passages(round.lines).length > 0;
    announceTrack(server, room.code);
    if (room.paused || round.phase === 'listening') {
      setPhase(server, room, round, room.currentTrack.given ? 'listening' : 'unavailable');
    } else {
      place(server, room, round);
    }
  }
  if (!room.paused && round.phase !== 'listening') muteBeforeEnd(server, room);
  schedule(server, room, round);
}

const endings = new WeakMap<RoomState, ReturnType<typeof setTimeout>>();

/** Coupe le son quand le morceau va s'enchaîner de lui-même. À appeler à chaque relevé de position. */
export function muteBeforeEnd(server: Server, room: RoomState) {
  clearTimeout(endings.get(room));
  const playback = currentPlayback(room);
  const left = playback?.playing ? playback.durationMs - playback.positionMs : Infinity;
  if (left > END_WATCH_MS) return;
  const track = room.currentTrack;
  endings.set(room, setTimeout(() => {
    if (roomModule.Room.get(room.code)?.currentTrack === track) askAdmin(server, room, 'lyrics_mute');
  }, Math.max(0, left - MUTE_BEFORE_END_MS)));
}

/**
 * Décide du sort d'un nouveau morceau. Sauf s'il est zappé, `lyrics_seek` dit à la page de l'admin
 * où placer le lecteur : elle ne rend le son qu'à ce moment-là.
 */
function place(server: Server, room: RoomState, round: Round) {
  const ready = (positionMs: number) => askAdmin(server, room, 'lyrics_seek', { positionMs });
  const choices = passages(round.lines);
  if (!choices.length) {
    setPhase(server, room, round, 'unavailable');
    return ready(0);
  }
  const start = chorus(round.lines) ?? verse(round.lines, choices);
  if (start !== undefined) {
    skipped.delete(room);
    return ready(choose(server, room, round, start));
  }
  const count = (skipped.get(room) ?? 0) + 1;
  if (count <= MAX_SKIPPED_IN_A_ROW) {
    skipped.set(room, count);
    return setPhase(server, room, round, 'skip');
  }
  skipped.delete(room);
  setPhase(server, room, round, 'choose');
  ready(0);
}

/** Une bonne réponse jugée : contrairement à une révélation, elle permet d'enchaîner. */
export function markSolved(room: RoomState) {
  const round = currentRound(room);
  if (round) round.solved = true;
}

export function lyricsCutRemaining(room: RoomState) {
  const round = currentRound(room);
  return round?.phase === 'cut' ? Math.max(0, round.remainingMs ?? 0) : undefined;
}

export function restoreLyricsCut(server: Server, room: RoomState, remainingMs: number) {
  const round = currentRound(room);
  if (!round) return;
  round.solved = false;
  round.next = undefined;
  countDown(server, room, round, 'cut', remainingMs);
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
    if (!room || room.paused || !['choose', 'playing', 'cut'].includes(round?.phase) || room.firstBuzz || room.trackIsFullyFound) {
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
