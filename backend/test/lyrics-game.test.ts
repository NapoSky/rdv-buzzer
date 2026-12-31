import type { Server, Socket } from 'socket.io';
import roomModule = require('../src/models/Room');
import logger = require('../src/utils/logger');
import { buzzerClosed, chorus, followPlayback, markSolved, passages, sendRound, visibleLyricsLines } from '../src/services/lyricsGameService';
import { cleanTitle } from '../src/services/lyricsService';
import { publishMusicTrack } from '../src/services/musicTrack';
import playerHandlers = require('../src/socket/handlers/playerHandlers');
import roomHandlers = require('../src/socket/handlers/roomHandlers');
import spectatorHandlers = require('../src/socket/handlers/spectatorHandlers');

const { Room, defaultRoomOptions } = roomModule;
const roomCode = 'CHANTE';
const lrc = [
  '[00:05.00] Voici le premier couplet chanté',
  '[00:28.00] La ligne juste avant la coupure',
  '[00:32.00] Cette phrase est la réponse secrète',
  '[00:36.00] La la la la la',
  '[00:50.00] Un autre passage du même morceau',
  '[00:55.00] Encore une seconde phrase à deviner',
  '[01:20.00] La ligne juste avant la coupure',
  '[01:24.00] Cette phrase est la réponse secrète',
].join('\n');

const events: { target: string; name: string; payload: any }[] = [];
const server = {
  to: (target: string) => {
    const channel = { except: () => channel, emit: (name: string, payload?: unknown) => events.push({ target, name, payload }) };
    return channel;
  },
} as unknown as Server;
const last = (target: string) => events.filter(event => event.target === target && event.name === 'lyrics_round').at(-1)?.payload;
const named = (name: string) => events.filter(event => event.name === name);
const cuts = () => named('lyrics_cut');

let title = 0;
function song(syncedLyrics: string | null) {
  const track = { id: 'video', artist: 'Les Testeurs', title: `Morceau ${++title}` };
  jest.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json([{
    trackName: cleanTitle(track.title), artistName: track.artist, duration: 200, instrumental: false, plainLyrics: 'texte', syncedLyrics,
  }]));
  return track;
}
function start(syncedLyrics: string | null, options = {}) {
  const track = song(syncedLyrics);
  Room.create(roomCode, 'admin', { ...defaultRoomOptions, roomType: 'Standard', musicProvider: 'youtube', lyricsGame: true, ...options });
  Room.resetMusicTrack(roomCode, track);
  return Room.get(roomCode);
}
// Comme un jugement « bonne réponse »
function solve() {
  markSolved(Room.get(roomCode));
  Room.updateTrackFoundStatus(roomCode, true, true);
}
// Comme « Révéler » : personne n'a trouvé
const reveal = () => Room.updateTrackFoundStatus(roomCode, false, true);
const noAutomaticPassage = lrc.split('\n').slice(0, 6).join('\n');
function report(positionMs: number, playing = true) {
  Room.get(roomCode).playback = { trackId: 'video', positionMs, durationMs: 200_000, playing, at: Date.now() };
  return followPlayback(server, roomCode);
}
function admin(id = 'admin') {
  const handlers: Record<string, (...args: any[]) => void> = {};
  roomHandlers.attachEvents({ id, on: (name: string, handler: () => void) => { handlers[name] = handler; } } as unknown as Socket, server);
  return (name: string, data = {}) => new Promise<any>(resolve => {
    handlers[name]({ roomCode, ...data }, resolve);
    if (name === 'lyrics_cut_lead' || name === 'pause_game') resolve(undefined);
  });
}

function spectatorLyrics() {
  const handlers: Record<string, (data: { roomCode: string }, callback: (response: unknown) => void) => void> = {};
  spectatorHandlers.attachEvents({ on: (name: string, handler: typeof handlers[string]) => { handlers[name] = handler; } }, server);
  return new Promise(resolve => handlers.spectator_lyrics({ roomCode }, resolve));
}

beforeEach(() => {
  jest.useFakeTimers({ now: Date.UTC(2026, 0, 1) });
  jest.spyOn(logger, 'warn').mockImplementation(() => {});
  jest.spyOn(Room, 'persistToRedis').mockResolvedValue(undefined as never);
  events.length = 0;
});
afterEach(() => {
  Room.delete(roomCode);
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('cuts just before the line, and gives the answer to the admin only', async () => {
  const room = start(lrc);
  expect(buzzerClosed(room)).toBe(true);
  await report(10_000);
  expect(last('admin')).toMatchObject({ phase: 'playing', answer: 'Cette phrase est la réponse secrète', cutAtMs: 32_000 });
  expect(named('lyrics_seek')).toEqual([{ target: 'admin', name: 'lyrics_seek', payload: { positionMs: 17_000 } }]);

  jest.advanceTimersByTime(21_799);
  expect(cuts()).toHaveLength(0);
  expect(buzzerClosed(room)).toBe(true);
  jest.advanceTimersByTime(1);
  expect(cuts()).toEqual([expect.objectContaining({ target: 'admin' })]);
  expect(buzzerClosed(room)).toBe(false);
  expect(last(roomCode)).toEqual({ phase: 'cut', before: 'La ligne juste avant la coupure', words: 6, remainingMs: 10_000, running: true, totalMs: 10_000 });

  const late = { id: 'late', emit: jest.fn() };
  sendRound(late as unknown as Socket, roomCode);
  expect(JSON.stringify([late.emit.mock.calls, events.filter(event => event.target !== 'admin')])).not.toMatch(/secrète/);
});

test('follows pauses and jumps of the player', async () => {
  start(lrc);
  await report(10_000);
  await report(12_000, false);
  jest.advanceTimersByTime(60_000);
  expect(cuts()).toHaveLength(0);
  // Avance rapide au-delà de la ligne : une autre est choisie
  await report(36_000);
  expect(last('admin')).toMatchObject({ phase: 'playing', cutAtMs: 50_000 });
  jest.advanceTimersByTime(13_800);
  expect(cuts()).toHaveLength(1);
});

test('plays through skipped passages during a game pause and catches the next one in place', async () => {
  const room = start(lrc);
  await report(17_000);
  await admin('player')('pause_game', { pause: true });
  expect(room.paused).toBe(false);
  await admin()('pause_game', { pause: true });
  expect(last(roomCode)).toEqual({ phase: 'listening' });
  expect(named('lyrics_continue')).toEqual([{ target: 'admin', name: 'lyrics_continue', payload: { resume: false } }]);
  await expect(spectatorLyrics()).resolves.toMatchObject({
    lyrics: { synced: true, lines: [{ timeMs: 5_000, text: 'Voici le premier couplet chanté' }] },
    playback: { playing: true },
  });
  jest.advanceTimersByTime(33_800);
  await report(50_800);
  expect(cuts()).toHaveLength(0);
  expect(visibleLyricsLines(room).at(-1)).toEqual({ timeMs: 50_000, text: 'Un autre passage du même morceau' });
  room.options.lyricsEnabled = false;
  await expect(spectatorLyrics()).resolves.toEqual({ lyrics: null, playback: null });
  room.options.lyricsEnabled = true;

  await admin()('pause_game', { pause: false });
  expect(last('admin')).toMatchObject({ phase: 'playing', cutAtMs: 55_000 });
  expect(visibleLyricsLines(room).at(-1)).toEqual({ timeMs: 55_000, text: '', masked: 6 });
  expect(named('lyrics_seek')).toHaveLength(1);
  expect(buzzerClosed(room)).toBe(true);
  jest.advanceTimersByTime(3_999);
  expect(cuts()).toHaveLength(0);
  jest.advanceTimersByTime(1);
  expect(cuts()).toHaveLength(1);
  expect(buzzerClosed(room)).toBe(false);
});

test('abandons a current cut on pause and resumes the audio without revealing the answer', async () => {
  const room = start(lrc);
  await report(17_000);
  jest.advanceTimersByTime(14_800);
  await report(31_800, false);
  expect(last(roomCode).phase).toBe('cut');
  room.players.p = { pseudo: 'Testeur', score: 15, isAdmin: false, disconnected: false, buzzed: true };
  room.firstBuzz = 'p';
  room.judgmentInProgress = true;

  await admin()('pause_game', { pause: true });
  expect(last(roomCode)).toEqual({ phase: 'listening' });
  expect(room.firstBuzz).toBeNull();
  expect(room.judgmentInProgress).toBe(false);
  expect(room.players.p).toMatchObject({ buzzed: false, score: 15 });
  expect(named('lyrics_continue')).toEqual([{ target: 'admin', name: 'lyrics_continue', payload: { resume: true } }]);
  jest.advanceTimersByTime(20_000);
  expect(named('lyrics_reveal')).toHaveLength(0);

  await report(45_000);
  await admin()('pause_game', { pause: false });
  expect(last('admin')).toMatchObject({ phase: 'playing', cutAtMs: 50_000 });
  expect(named('lyrics_seek')).toHaveLength(1);
});

test('keeps listening across track changes after a pause when the current title has no passage left', async () => {
  const room = start(lrc);
  await report(17_000);
  await admin()('pause_game', { pause: true });
  await report(197_000);
  await admin()('pause_game', { pause: false });
  jest.advanceTimersByTime(2_900);
  expect(last(roomCode)).toEqual({ phase: 'listening' });
  expect(named('lyrics_next')).toHaveLength(0);
  expect(named('lyrics_mute')).toHaveLength(0);

  Room.resetMusicTrack(roomCode, song(lrc));
  await report(26_000);
  expect(last('admin')).toMatchObject({ phase: 'playing', cutAtMs: 32_000 });
  expect(named('lyrics_seek')).toHaveLength(1);
});

test('lets a title that starts during a pause play without muting or seeking', async () => {
  start(lrc);
  await admin()('pause_game', { pause: true });
  await report(26_000);
  expect(last(roomCode)).toEqual({ phase: 'listening' });
  expect(named('lyrics_round').some(event => event.payload.phase === 'loading')).toBe(false);
  expect(named('lyrics_seek')).toHaveLength(0);

  await admin()('pause_game', { pause: false });
  expect(last('admin')).toMatchObject({ phase: 'playing', cutAtMs: 32_000 });
  expect(named('lyrics_seek')).toHaveLength(0);
});

test('plays a track without synced lyrics as a Standard round', async () => {
  const room = start(null);
  await report(10_000);
  expect(last(roomCode)).toEqual({ phase: 'unavailable' });
  expect(buzzerClosed(room)).toBe(false);
  // Replacé au début : le son coupé pendant la recherche ne fait rien manquer
  expect(named('lyrics_seek')[0].payload).toEqual({ positionMs: 0 });
});

test('does not cut once the answer is out, nor after the track changed', async () => {
  start(lrc);
  await report(31_000 - 1_000);
  Room.updateTrackFoundStatus(roomCode, false, true);
  jest.advanceTimersByTime(60_000);
  expect(cuts()).toHaveLength(0);

  const room = start(lrc);
  await report(10_000);
  Room.resetMusicTrack(roomCode, { id: 'next', artist: 'A', title: 'B' });
  jest.advanceTimersByTime(60_000);
  expect(cuts()).toHaveLength(0);
  expect(buzzerClosed(room)).toBe(true);
});

test('lets the admin, and nobody else, move the cut', async () => {
  const room = start(lrc);
  await report(10_000);
  await expect(admin('player')('lyrics_passage')).resolves.toEqual({ error: expect.any(String) });
  await admin('player')('lyrics_cut_lead', { leadMs: 1000 });
  expect(room.options.lyricsCutLeadMs).toBeUndefined();

  await admin()('lyrics_cut_lead', { leadMs: 1000 });
  jest.advanceTimersByTime(21_000);
  expect(cuts()).toHaveLength(1);
  await report(31_000, false);

  const move = (direction: string) => admin()('lyrics_passage', { direction });
  await expect(move('next')).resolves.toEqual({ success: true, positionMs: 35_000 });
  expect(last('admin')).toMatchObject({ phase: 'playing', cutAtMs: 50_000, hasPrevious: true, hasNext: true });
  expect(last(roomCode)).toEqual({ phase: 'playing' });
  await move('next');
  expect(last('admin')).toMatchObject({ cutAtMs: 55_000, hasNext: false });
  await expect(move('next')).resolves.toEqual({ error: expect.any(String) });
  await move('previous');
  await expect(move('previous')).resolves.toEqual({ success: true, positionMs: 17_000 });

  // Un relevé parti avant le déplacement du lecteur ne doit pas faire sauter le passage choisi
  await report(47_000);
  expect(last('admin')).toMatchObject({ phase: 'playing', cutAtMs: 32_000 });
  await report(17_000);
  jest.advanceTimersByTime(14_000);
  expect(cuts()).toHaveLength(2);
});

test('shows the spectators the lyrics up to a masked line, and nothing after it', async () => {
  const room = start(lrc);
  expect(visibleLyricsLines(room)).toBeNull();
  await report(10_000);
  expect(visibleLyricsLines(room)).toEqual([
    { timeMs: 5_000, text: 'Voici le premier couplet chanté' },
    { timeMs: 28_000, text: 'La ligne juste avant la coupure' },
    { timeMs: 32_000, text: '', masked: 6 },
  ]);
});

test('leaves the other room types alone', async () => {
  const room = start(lrc, { lyricsGame: undefined });
  await report(10_000);
  expect(events).toHaveLength(0);
  expect(buzzerClosed(room)).toBe(false);
});

test('skips lines that are too short, repetitive, already heard or right after a break', () => {
  const lines = [
    '', 'Une ligne après un blanc musical', 'oh oh oh oh oh', 'trop court', 'Celle-ci convient très bien',
    'une ligne après un blanc musical !', 'Et celle-là aussi convient',
  ].map((text, index) => ({ timeMs: index * 1000, text }));
  expect(passages(lines)).toEqual([4, 6]);
});

test('starts on the first chorus, wherever the player already is', async () => {
  const song = [
    [5, 'Premier couplet que personne ne connaît'], [9, 'Il raconte une histoire assez longue'],
    [14, 'Le silence gagne les rues désertes'],
    [20, 'Voici le refrain que tout le monde attend'], [24, 'Et tout le monde le chante ensemble'],
    [40, 'Deuxième couplet encore moins connu'], [44, 'Il continue la même histoire ici'],
    [60, 'Voici le refrain que tout le monde attend'], [64, 'Et tout le monde le chante, ensemble !'],
    [90, 'Un pont original vers la fin'], [95, 'On répète cette phrase finale'], [99, 'On répète cette phrase finale'],
  ] as const;
  const stamp = (seconds: number) => `[${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}.00]`;
  start(song.map(([seconds, text]) => `${stamp(seconds)} ${text}`).join('\n'));
  await report(0);
  expect(last('admin')).toMatchObject({ cutAtMs: 24_000, answer: 'Et tout le monde le chante ensemble', hasPrevious: true, hasNext: true });

  expect(named('lyrics_seek')[0].payload).toEqual({ positionMs: 9_000 });

  // L'admin avance au-delà du refrain : la ligne suivante pas encore entendue est prise
  jest.advanceTimersByTime(6_000);
  await report(30_000);
  expect(last('admin')).toMatchObject({ cutAtMs: 40_000 });
  expect(chorus([{ timeMs: 0, text: 'Aucune ligne ne revient ici' }, { timeMs: 1000, text: 'Donc pas de refrain ici' }])).toBeUndefined();
});

test('uses the first eligible verse after the opening and after two close sung lines', async () => {
  const room = start([
    '[00:10.00] La lumière traverse les nuages',
    '[00:14.00] Nos ombres avancent sur le sable',
    '[00:18.00] Une étoile veille sur la plage',
    '[00:29.00] Le vent revient par les collines',
    '[00:33.00] On voit les barques au loin',
    '[00:39.00] Le phare éclaire les rochers',
    '[00:43.00] On ferme les yeux un instant',
    '[01:05.00] Les voiles disparaissent à l’aube',
  ].join('\n'));
  await report(0);
  expect(last('admin')).toMatchObject({ phase: 'playing', answer: 'Le phare éclaire les rochers', cutAtMs: 39_000 });
  expect(named('lyrics_seek')[0].payload).toEqual({ positionMs: 24_000 });
  expect(named('lyrics_next')).toHaveLength(0);
  expect(visibleLyricsLines(room).at(-1)).toEqual({ timeMs: 39_000, text: '', masked: 5 });

  await report(24_000);
  jest.advanceTimersByTime(14_799);
  expect(cuts()).toHaveLength(0);
  jest.advanceTimersByTime(1);
  expect(last(roomCode)).toMatchObject({ phase: 'cut', before: 'On voit les barques au loin', words: 5 });
});

test('keeps the skip fallback for a verse past the first sixty percent of the sung section', async () => {
  start([
    '[00:20.00] La barque dort sous les arbres',
    '[00:34.00] Les feuilles tournent sur l’eau',
    '[00:38.00] Un oiseau traverse le ciel',
    '[00:44.00] La brume découvre les collines',
    '[00:50.00] Les passants reprennent leur chemin',
    '[00:54.00] Un rayon éclaire les fenêtres',
    '[02:30.00]',
  ].join('\n'));
  await report(0);
  expect(last(roomCode)).toEqual({ phase: 'skip' });
  expect(named('lyrics_next')).toHaveLength(1);
  expect(named('lyrics_seek')).toHaveLength(0);
});

test('skips a track without an automatic passage, but not a whole playlist of them', async () => {
  const room = start(noAutomaticPassage);
  await report(10_000);
  expect(last(roomCode)).toEqual({ phase: 'skip' });
  expect(buzzerClosed(room)).toBe(true);
  await report(12_000);
  await report(14_000);
  expect(named('lyrics_next')).toHaveLength(1);
  expect(named('lyrics_seek')).toHaveLength(0);

  const nextTrack = async () => {
    Room.resetMusicTrack(roomCode, song(noAutomaticPassage));
    await report(1_000);
  };
  for (let skip = 2; skip <= 5; skip++) await nextTrack();
  expect(named('lyrics_next')).toHaveLength(5);

  // Le sixième reste : l'admin choisit un passage
  await nextTrack();
  expect(named('lyrics_next')).toHaveLength(5);
  expect(last(roomCode)).toEqual({ phase: 'choose' });
  expect(named('lyrics_seek')[0].payload).toEqual({ positionMs: 0 });
  await expect(admin()('lyrics_passage', { direction: 'next' })).resolves.toEqual({ success: true, positionMs: 13_000 });
  expect(last('admin')).toMatchObject({ phase: 'playing', cutAtMs: 28_000 });
});

test('counts ten seconds from the cut, freezes during a buzz, reveals, then moves on', async () => {
  const room = start(lrc);
  await report(17_000);
  jest.advanceTimersByTime(14_800);
  expect(last(roomCode)).toMatchObject({ phase: 'cut', remainingMs: 10_000 });

  jest.advanceTimersByTime(9_000);
  room.firstBuzz = 'player';
  jest.advanceTimersByTime(30_000);
  expect(last(roomCode)).toMatchObject({ phase: 'cut', running: false });
  expect(named('lyrics_reveal')).toHaveLength(0);

  // Mauvaise réponse : les autres ont au moins trois secondes
  room.firstBuzz = null;
  jest.advanceTimersByTime(100);
  expect(last(roomCode)).toMatchObject({ running: true, remainingMs: 3_000 });
  expect(buzzerClosed(room)).toBe(false);
  jest.advanceTimersByTime(3_000);
  expect(buzzerClosed(room)).toBe(true);
  jest.advanceTimersByTime(600);
  expect(named('lyrics_reveal')).toHaveLength(1);

  solve();
  jest.advanceTimersByTime(100);
  expect(last(roomCode)).toMatchObject({ phase: 'revealed', answer: 'Cette phrase est la réponse secrète', remainingMs: 15_000 });
  jest.advanceTimersByTime(14_900);
  expect(named('lyrics_next')).toHaveLength(0);
  jest.advanceTimersByTime(60_000);
  expect(named('lyrics_next')).toHaveLength(1);
});

test('asks for silence just before the song ends by itself', async () => {
  start(lrc);
  await report(17_000);
  await report(197_000);
  jest.advanceTimersByTime(1_900);
  expect(named('lyrics_mute')).toHaveLength(0);
  jest.advanceTimersByTime(100);
  expect(named('lyrics_mute')).toEqual([expect.objectContaining({ target: 'admin' })]);
});

test('announces the track with artist and title, unless it has no lyrics to guess', async () => {
  const screens = () => named('music_track_changed').filter(event => event.target === roomCode).map(event => event.payload.track);
  start(lrc);
  events.length = 0;
  publishMusicTrack(server, roomCode, song(lrc));
  expect(named('music_track_changed').map(event => event.target)).toEqual(['admin']);
  await report(1_000);
  expect(screens()).toEqual([expect.objectContaining({ artist: 'Les Testeurs', title: `Morceau ${title}` })]);

  events.length = 0;
  publishMusicTrack(server, roomCode, song(null));
  await report(1_000);
  expect(screens()).toHaveLength(1);
  expect(screens()[0]).toMatchObject({ artist: undefined, title: undefined });
});

test('uses the delays chosen for the room', async () => {
  start(lrc, { lyricsAnswerDelay: 20, lyricsNextDelay: 5 });
  await report(17_000);
  jest.advanceTimersByTime(15_000);
  expect(last(roomCode)).toMatchObject({ phase: 'cut', totalMs: 20_000 });
  jest.advanceTimersByTime(20_000);
  expect(named('lyrics_reveal')).toHaveLength(0);
  jest.advanceTimersByTime(600);
  expect(named('lyrics_reveal')).toHaveLength(1);
  solve();
  jest.advanceTimersByTime(5_100);
  expect(named('lyrics_next')).toHaveLength(1);
});

test('nobody found: the song plays on to another gap, and only the admin changes track', async () => {
  const room = start(lrc);
  await report(17_000);
  jest.advanceTimersByTime(15_000);
  reveal();
  jest.advanceTimersByTime(100);
  expect(last(roomCode)).toMatchObject({ phase: 'revealed', again: true, remainingMs: undefined });

  room.players.p = { pseudo: 'Testeur', score: 0, isAdmin: false, disconnected: false, buzzed: true, penalty: { remainingMs: 5_000, duration: 5_000, isPenalty: true, frozen: false } };
  await report(39_000);
  expect(last(roomCode)).toMatchObject({ phase: 'revealed' });
  events.length = 0;
  await report(41_000);
  expect(last('admin')).toMatchObject({ phase: 'playing', cutAtMs: 50_000 });
  expect(named('lyrics_seek')).toHaveLength(0);
  expect(room.trackIsFullyFound).toBe(false);
  expect(room.players.p).toEqual({ pseudo: 'Testeur', score: 0, isAdmin: false, disconnected: false, buzzed: false });
  expect(named('judge_answer').at(-1).payload).toMatchObject({ artistFound: false, titleFound: false });
  jest.advanceTimersByTime(8_800);
  expect(cuts()).toHaveLength(1);
  expect(buzzerClosed(room)).toBe(false);

  // Plus de passage assez loin : on en reste là
  reveal();
  jest.advanceTimersByTime(120_000);
  expect(last(roomCode)).toMatchObject({ phase: 'revealed', again: false });
  expect(named('lyrics_next')).toHaveLength(0);
});

test('a correct judgment, unlike a reveal, moves on to the next track', async () => {
  const room = start(lrc);
  room.players.p = { pseudo: 'Testeur', score: 0, isAdmin: false, disconnected: false, buzzed: false };
  await report(17_000);
  jest.advanceTimersByTime(15_000);
  const handlers: Record<string, (data: object) => void> = {};
  playerHandlers.attachEvents({ id: 'admin', on: (name: string, handler: () => void) => { handlers[name] = handler; } }, server);
  handlers.judge_response({ roomCode, playerId: 'p', judgment: 'correct' });
  jest.advanceTimersByTime(20_000);
  expect(named('lyrics_next')).toHaveLength(1);
});

test('lets the admin stay on the track after the reveal', async () => {
  start(lrc);
  await report(17_000);
  jest.advanceTimersByTime(15_000);
  solve();
  jest.advanceTimersByTime(1_000);
  void admin()('lyrics_stay');
  jest.advanceTimersByTime(60_000);
  expect(named('lyrics_next')).toHaveLength(0);
});

test('undoing a correct verdict restores the same cut and cancels the next track', async () => {
  const room = start(lrc);
  room.players.p = { pseudo: 'Testeur', score: 0, isAdmin: false, disconnected: false, buzzed: true };
  await report(17_000);
  jest.advanceTimersByTime(15_000);
  Room.setFirstBuzz(roomCode, 'p');
  const handlers: Record<string, (data: object, callback?: (response: object) => void) => void> = {};
  playerHandlers.attachEvents({ id: 'admin', on: (name: string, handler: typeof handlers[string]) => { handlers[name] = handler; } }, server);
  handlers.judge_response({ roomCode, playerId: 'p', judgment: 'correct' });
  const judgmentId = room.lastJudgment?.id;
  jest.advanceTimersByTime(1_000);
  expect(last(roomCode)).toMatchObject({ phase: 'revealed' });

  const reply = jest.fn();
  handlers.undo_judgment({ roomCode, judgmentId }, reply);
  expect(reply).toHaveBeenCalledWith({ success: true });
  expect(last(roomCode)).toMatchObject({ phase: 'cut', words: 6, running: false });
  expect(last(roomCode).answer).toBeUndefined();
  expect(room.firstBuzz).toBe('p');
  expect(room.players.p.score).toBe(0);
  jest.advanceTimersByTime(20_000);
  expect(named('lyrics_next')).toHaveLength(0);
});

test('waits for the admin when tracks do not follow on automatically', async () => {
  const room = start(lrc, { lyricsAutoNext: false });
  await report(17_000);
  jest.advanceTimersByTime(15_000);
  solve();
  jest.advanceTimersByTime(60_000);
  expect(last(roomCode)).toMatchObject({ phase: 'revealed', answer: 'Cette phrase est la réponse secrète', remainingMs: undefined });
  expect(named('lyrics_next')).toHaveLength(0);

  // Désactivé pendant le décompte
  start(lrc);
  await report(17_000);
  jest.advanceTimersByTime(15_000);
  solve();
  jest.advanceTimersByTime(5_000);
  Room.get(roomCode).options.lyricsAutoNext = false;
  jest.advanceTimersByTime(60_000);
  expect(named('lyrics_next')).toHaveLength(0);
  expect(room).not.toBe(Room.get(roomCode));
});
