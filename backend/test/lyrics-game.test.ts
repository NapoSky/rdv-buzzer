import type { Server, Socket } from 'socket.io';
import roomModule = require('../src/models/Room');
import logger = require('../src/utils/logger');
import { attachLyricsGameHandlers, chorus, followPlayback, maskedLines, passages, sendRound, waitingForCut } from '../src/services/lyricsGameService';
import { cleanTitle } from '../src/services/lyricsService';

const { Room, defaultRoomOptions } = roomModule;
const roomCode = 'CHANTE';
const lrc = [
  '[00:05.00] Voici le premier couplet chanté',
  '[00:28.00] La ligne juste avant la coupure',
  '[00:32.00] Cette phrase est la réponse secrète',
  '[00:36.00] La la la la la',
  '[00:50.00] Un autre passage du même morceau',
  '[00:55.00] Encore une seconde phrase à deviner',
].join('\n');

const events: { target: string; name: string; payload: any }[] = [];
const server = {
  to: (target: string) => {
    const channel = { except: () => channel, emit: (name: string, payload?: unknown) => events.push({ target, name, payload }) };
    return channel;
  },
} as unknown as Server;
const last = (target: string) => events.filter(event => event.target === target && event.name === 'lyrics_round').at(-1)?.payload;
const cuts = () => events.filter(event => event.name === 'lyrics_cut');

let title = 0;
function start(syncedLyrics: string | null, options = {}) {
  const track = { id: 'video', artist: 'Les Testeurs', title: `Morceau ${++title}` };
  jest.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json([{
    trackName: cleanTitle(track.title), artistName: track.artist, duration: 200, instrumental: false, plainLyrics: 'texte', syncedLyrics,
  }]));
  Room.create(roomCode, 'admin', { ...defaultRoomOptions, roomType: 'Standard', musicProvider: 'youtube', lyricsGame: true, ...options });
  Room.resetMusicTrack(roomCode, track);
  return Room.get(roomCode);
}
function report(positionMs: number, playing = true) {
  Room.get(roomCode).playback = { trackId: 'video', positionMs, durationMs: 200_000, playing, at: Date.now() };
  return followPlayback(server, roomCode);
}
function admin(id = 'admin') {
  const handlers: Record<string, (...args: any[]) => void> = {};
  attachLyricsGameHandlers({ id, on: (name: string, handler: () => void) => { handlers[name] = handler; } } as unknown as Socket, server);
  return (name: string, data = {}) => new Promise<any>(resolve => {
    handlers[name]({ roomCode, ...data }, resolve);
    if (name === 'lyrics_cut_lead') resolve(undefined);
  });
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
  expect(waitingForCut(room)).toBe(true);
  await report(10_000);
  expect(last('admin')).toMatchObject({ phase: 'playing', answer: 'Cette phrase est la réponse secrète', cutAtMs: 32_000 });

  jest.advanceTimersByTime(21_799);
  expect(cuts()).toHaveLength(0);
  expect(waitingForCut(room)).toBe(true);
  jest.advanceTimersByTime(1);
  expect(cuts()).toEqual([expect.objectContaining({ target: 'admin' })]);
  expect(waitingForCut(room)).toBe(false);
  expect(last(roomCode)).toEqual({ phase: 'cut', before: 'La ligne juste avant la coupure', words: 6 });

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

test('plays a track without synced lyrics as a Standard round', async () => {
  const room = start(null);
  await report(10_000);
  expect(last(roomCode)).toEqual({ phase: 'unavailable' });
  expect(waitingForCut(room)).toBe(false);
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
  expect(waitingForCut(room)).toBe(true);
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
  await expect(move('next')).resolves.toEqual({ success: true, positionMs: 42_000 });
  expect(last('admin')).toMatchObject({ phase: 'playing', cutAtMs: 50_000, hasPrevious: true, hasNext: true });
  expect(last(roomCode)).toEqual({ phase: 'playing' });
  await move('next');
  expect(last('admin')).toMatchObject({ cutAtMs: 55_000, hasNext: false });
  await expect(move('next')).resolves.toEqual({ error: expect.any(String) });
  await move('previous');
  await expect(move('previous')).resolves.toEqual({ success: true, positionMs: 24_000 });

  // Un relevé parti avant le déplacement du lecteur ne doit pas faire sauter le passage choisi
  await report(47_000);
  expect(last('admin')).toMatchObject({ phase: 'playing', cutAtMs: 32_000 });
  await report(24_000);
  jest.advanceTimersByTime(7_000);
  expect(cuts()).toHaveLength(2);
});

test('shows the spectators the lyrics up to a masked line, and nothing after it', async () => {
  const room = start(lrc);
  expect(maskedLines(room)).toBeNull();
  await report(10_000);
  expect(maskedLines(room)).toEqual([
    { timeMs: 5_000, text: 'Voici le premier couplet chanté' },
    { timeMs: 28_000, text: 'La ligne juste avant la coupure' },
    { timeMs: 32_000, text: '', masked: 6 },
  ]);
});

test('leaves the other room types alone', async () => {
  const room = start(lrc, { lyricsGame: undefined });
  await report(10_000);
  expect(events).toHaveLength(0);
  expect(waitingForCut(room)).toBe(false);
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
    [20, 'Voici le refrain que tout le monde attend'], [24, 'Et tout le monde le chante ensemble'],
    [40, 'Deuxième couplet encore moins connu'], [44, 'Il continue la même histoire ici'],
    [60, 'Voici le refrain que tout le monde attend'], [64, 'Et tout le monde le chante, ensemble !'],
    [90, 'Un pont original vers la fin'], [95, 'On répète cette phrase finale'], [99, 'On répète cette phrase finale'],
  ] as const;
  const stamp = (seconds: number) => `[${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}.00]`;
  start(song.map(([seconds, text]) => `${stamp(seconds)} ${text}`).join('\n'));
  await report(0);
  expect(last('admin')).toMatchObject({ cutAtMs: 24_000, answer: 'Et tout le monde le chante ensemble', hasPrevious: true, hasNext: true });

  // Refrain déjà passé : on revient à une ligne pas encore entendue
  await report(30_000);
  expect(last('admin')).toMatchObject({ cutAtMs: 40_000 });
  expect(chorus([{ timeMs: 0, text: 'Aucune ligne ne revient ici' }, { timeMs: 1000, text: 'Donc pas de refrain ici' }])).toBeUndefined();
});
