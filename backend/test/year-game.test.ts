import type { Server, Socket } from 'socket.io';
import roomModule = require('../src/models/Room');
import logger = require('../src/utils/logger');
import { releaseYear } from '../src/services/releaseYearService';
import { attachYearGameHandlers, buzzerReplaced, followYearRound, sendYearRound, yearLines } from '../src/services/yearGameService';

const { Room, defaultRoomOptions } = roomModule;
const roomCode = 'ANNEE';
const lrc = [
  '[00:10.00] Un premier couplet tranquille', '[00:14.00] Qui raconte une petite histoire',
  '[00:40.00] Voici le refrain du morceau', '[00:44.00] Que tout le monde chante ensemble',
  '[01:20.00] Voici le refrain du morceau', '[01:24.00] Que tout le monde chante ensemble', '[01:50.00] Et la fin arrive doucement',
].join('\n');

const events: { target: string; name: string; payload: any }[] = [];
const server = {
  to: (target: string) => {
    const channel = { except: () => channel, emit: (name: string, payload?: unknown) => events.push({ target, name, payload }) };
    return channel;
  },
} as unknown as Server;
const named = (name: string, target?: string) => events.filter(event => event.name === name && (!target || event.target === target));
const last = (target: string) => named('year_round', target).at(-1)?.payload;

let title = 0;
function mockSources(date: string | null, syncedLyrics: string | null, track: { artist: string; title: string }) {
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (url) => String(url).includes('itunes')
    ? Response.json({ results: date ? [
      { artistName: 'Quelqu’un d’autre', trackName: track.title, releaseDate: '1950-01-01T12:00:00Z' },
      { artistName: track.artist, trackName: track.title, releaseDate: `${date}-06-01T12:00:00Z` },
    ] : [] })
    : Response.json([{ trackName: track.title, artistName: track.artist, duration: 200, instrumental: false, plainLyrics: 'texte', syncedLyrics }]));
}
function start(date: string | null, { lyrics = lrc as string | null, spotify = undefined as number | undefined, options = {} } = {}) {
  const track = { id: 'video', artist: 'Les Testeurs', title: `Millésime ${++title}`, releaseYear: spotify };
  mockSources(date, lyrics, track);
  Room.create(roomCode, 'admin', { ...defaultRoomOptions, roomType: 'Standard', musicProvider: 'youtube', yearGame: true, ...options });
  const player = { score: 0, isAdmin: false, buzzed: false, disconnected: false };
  Room.addPlayer(roomCode, 'admin', { ...player, pseudo: 'Admin', isAdmin: true });
  for (const pseudo of ['Aline', 'Bruno', 'Chloé']) Room.addPlayer(roomCode, pseudo, { ...player, pseudo });
  Room.resetMusicTrack(roomCode, track);
  return Room.get(roomCode);
}
function report(positionMs: number, playing = true) {
  Room.get(roomCode).playback = { trackId: 'video', positionMs, durationMs: 200_000, playing, at: Date.now() };
  return followYearRound(server, roomCode);
}
function as(id: string) {
  const handlers: Record<string, (...args: any[]) => void> = {};
  attachYearGameHandlers({ id, on: (name: string, handler: () => void) => { handlers[name] = handler; } } as unknown as Socket, server);
  return (name: string, data = {}) => {
    let answer: any;
    handlers[name]({ roomCode, ...data }, (reply: unknown) => { answer = reply; });
    return answer;
  };
}
const scores = () => Object.values(Room.get(roomCode).players).filter(player => !player.isAdmin).map(player => player.score);

beforeEach(() => {
  jest.useFakeTimers({ now: Date.UTC(2026, 5, 1) });
  jest.spyOn(logger, 'warn').mockImplementation(() => {});
  jest.spyOn(Room, 'persistToRedis').mockResolvedValue(undefined as never);
  events.length = 0;
});
afterEach(() => {
  Room.delete(roomCode);
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('counts down on the chorus, keeps the year secret, then scores by distance', async () => {
  const room = start('1984');
  expect(buzzerReplaced(room)).toBe(true);
  await report(1_000);
  expect(named('lyrics_seek')).toEqual([{ target: 'admin', name: 'lyrics_seek', payload: { positionMs: 39_000 } }]);
  expect(last('admin')).toMatchObject({ phase: 'playing', year: 1984, doubtful: false, remainingMs: 15_000, running: false });
  expect(yearLines(room)).toHaveLength(7);

  // Le compteur attend que la musique ait rejoint le refrain
  jest.advanceTimersByTime(2_000);
  await report(39_000);
  jest.advanceTimersByTime(100);
  expect(last(roomCode)).toMatchObject({ remainingMs: 15_000, running: true });

  expect(as('Aline')('year_answer', { year: 1990 })).toEqual({ success: true });
  expect(as('Aline')('year_answer', { year: 1984 })).toEqual({ success: true });
  expect(as('Bruno')('year_answer', { year: 1981 })).toEqual({ success: true });
  for (const year of [1200, 2500, '1984', 1984.5, null]) expect(as('Chloé')('year_answer', { year })).toHaveProperty('error');
  expect(as('admin')('year_answer', { year: 1984 })).toHaveProperty('error');
  expect(JSON.stringify(events.filter(event => event.target !== 'admin'))).not.toMatch(/19\d\d/);

  const back = { id: 'Aline', emit: jest.fn() };
  sendYearRound(back as unknown as Socket, roomCode);
  expect(back.emit).toHaveBeenCalledWith('year_round', expect.objectContaining({ mine: 1984, year: undefined }));

  jest.advanceTimersByTime(15_700);
  // Chloé n'a rien touché : le 1990 affiché sur son téléphone compte
  expect(last(roomCode)).toMatchObject({ phase: 'revealed', year: 1984, results: [
    { pseudo: 'Aline', year: 1984, points: 10 }, { pseudo: 'Bruno', year: 1981, points: 7 }, { pseudo: 'Chloé', year: 1990, points: 4 },
  ] });
  expect(scores()).toEqual([10, 7, 4]);
  expect(named('judge_answer', roomCode).at(-1)?.payload).toMatchObject({ artistFound: true, titleFound: true, trackInfo: { artist: 'Les Testeurs' } });
  expect(as('Chloé')('year_answer', { year: 1984 })).toHaveProperty('error');
  await report(80_000);
  jest.advanceTimersByTime(60_000);
  expect(scores()).toEqual([10, 7, 4]);
});

test('freezes while the music is paused, and lets the admin reveal early', async () => {
  start('1984', { lyrics: null, options: { yearAnswerSeconds: 30 } });
  await report(1_000);
  expect(named('lyrics_seek')).toEqual([{ target: 'admin', name: 'lyrics_seek', payload: { positionMs: 0 } }]);
  expect(last(roomCode)).toMatchObject({ phase: 'playing', totalMs: 30_000, running: true });
  jest.advanceTimersByTime(10_000);
  await report(20_000, false);
  jest.advanceTimersByTime(60_000);
  expect(last(roomCode)).toMatchObject({ phase: 'playing', running: false });

  as('Aline')('year_reveal');
  expect(last(roomCode).phase).toBe('playing');
  as('admin')('year_reveal');
  expect(last(roomCode).phase).toBe('revealed');
});

test('lets only the admin correct the year, and recounts the points', async () => {
  const room = start('1984', { lyrics: null });
  await report(10_000);
  as('Aline')('year_answer', { year: 1984 });
  as('Bruno')('year_answer', { year: 1974 });
  as('admin')('year_reveal');
  expect(scores()).toEqual([10, 0, 4]);
  room.players.Aline.score += 5;
  expect(as('Aline')('year_set', { year: 1974 })).toHaveProperty('error');
  expect(as('admin')('year_set', { year: 12 })).toHaveProperty('error');
  expect(as('admin')('year_set', { year: 1975 })).toEqual({ success: true });
  expect(scores()).toEqual([6, 9, 0]);
  expect(last(roomCode)).toMatchObject({ year: 1975, results: [{ pseudo: 'Bruno' }, { pseudo: 'Aline' }, { pseudo: 'Chloé' }] });
});

test('does not answer for a player who is away', async () => {
  const room = start('1990', { lyrics: null });
  room.players.Chloé.disconnected = true;
  await report(10_000);
  as('admin')('year_reveal');
  expect(scores()).toEqual([10, 10, 0]);
});

test('plays a Standard round without a year, unless the admin types it', async () => {
  const room = start(null);
  await report(1_000);
  expect(last(roomCode)).toMatchObject({ phase: 'unavailable' });
  expect(buzzerReplaced(room)).toBe(false);
  expect(as('admin')('year_set', { year: 1999 })).toEqual({ success: true });
  expect(last('admin')).toMatchObject({ phase: 'playing', year: 1999 });
  expect(buzzerReplaced(room)).toBe(true);
});

test('places a track without a year too, and asks for silence before it ends', async () => {
  start(null);
  await report(1_000);
  expect(named('lyrics_seek')).toEqual([{ target: 'admin', name: 'lyrics_seek', payload: { positionMs: 0 } }]);
  await report(197_000);
  jest.advanceTimersByTime(2_000);
  expect(named('lyrics_mute')).toEqual([expect.objectContaining({ target: 'admin' })]);
});

test('gives artist and title but never the year, unless there is no year to find', async () => {
  const screens = () => named('music_track_changed', roomCode).at(-1).payload.track;
  start('1984', { spotify: 1984 });
  await report(1_000);
  expect(screens()).toMatchObject({ artist: 'Les Testeurs', title: `Millésime ${title}` });
  expect(screens()).not.toHaveProperty('releaseYear');

  start(null);
  await report(1_000);
  expect(screens()).toMatchObject({ artist: undefined, title: undefined });
  as('admin')('year_set', { year: 1999 });
  expect(named('judge_answer', roomCode).at(-1).payload.trackInfo).toMatchObject({ artist: 'Les Testeurs' });
});

test('drops the round when the track changes', async () => {
  const room = start('1984', { lyrics: null });
  await report(10_000);
  as('Aline')('year_answer', { year: 1984 });
  Room.resetMusicTrack(roomCode, { id: 'next', artist: 'A', title: 'B' });
  jest.advanceTimersByTime(60_000);
  expect(named('judge_answer')).toHaveLength(0);
  expect(room.players.Aline.score).toBe(0);
});

test('leaves the other rooms alone', async () => {
  const room = start('1984', { options: { yearGame: undefined } });
  await report(10_000);
  expect(events).toHaveLength(0);
  expect(buzzerReplaced(room)).toBe(false);
  expect(yearLines(room)).toBeNull();
});

test('prefers the oldest of the Spotify and iTunes years, and flags a disagreement', async () => {
  const year = (date: string | null, spotify?: number) => {
    const track = { artist: 'Les Testeurs', title: `Source ${++title}` };
    mockSources(date, null, track);
    return releaseYear({ ...track, releaseYear: spotify });
  };
  await expect(year('1984', 2010)).resolves.toEqual({ year: 1984, doubtful: true });
  await expect(year('1984', 1984)).resolves.toEqual({ year: 1984, doubtful: false });
  await expect(year(null, 1984)).resolves.toEqual({ year: 1984, doubtful: false });
  await expect(year(null)).resolves.toBeNull();
  jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('hors ligne'));
  await expect(releaseYear({ artist: 'Les Testeurs', title: 'Panne', releaseYear: 1984 })).resolves.toEqual({ year: 1984, doubtful: false });
});
