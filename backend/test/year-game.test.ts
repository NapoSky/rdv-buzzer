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
    handlers[name]({ roomCode, roundId: last(roomCode)?.id, ...data }, (reply: unknown) => { answer = reply; });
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
  jest.spyOn(Math, 'random').mockReturnValue(0);
  const room = start('1984');
  expect(buzzerReplaced(room)).toBe(true);
  await report(1_000);
  const { startYear } = last(roomCode);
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
  for (const { payload } of named('year_round', roomCode)) {
    expect(payload.year).toBeUndefined();
    expect(payload.results).toBeUndefined();
  }

  const back = { id: 'Aline', emit: jest.fn() };
  sendYearRound(back as unknown as Socket, roomCode);
  expect(back.emit).toHaveBeenCalledWith('year_round', expect.objectContaining({ mine: 1984, year: undefined }));

  jest.advanceTimersByTime(15_700);
  expect(last(roomCode)).toMatchObject({ phase: 'revealed', year: 1984, results: [
    { pseudo: 'Aline', year: 1984, points: 10 }, { pseudo: 'Bruno', year: 1981, points: 7 },
    { pseudo: 'Chloé', year: startYear, points: 0 },
  ] });
  expect(scores()).toEqual([10, 7, 0]);
  expect(named('judge_answer', roomCode).at(-1)?.payload).toMatchObject({ artistFound: true, titleFound: true, trackInfo: { artist: 'Les Testeurs' } });
  expect(as('Chloé')('year_answer', { year: 1984 })).toHaveProperty('error');
  await report(80_000);
  jest.advanceTimersByTime(60_000);
  expect(scores()).toEqual([10, 7, 0]);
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

test('advances once after fifteen seconds and freezes while the room or player is paused', async () => {
  const room = start('1984', { lyrics: null });
  await report(10_000);
  room.paused = true;
  as('admin')('year_reveal');
  const { id } = last(roomCode);
  expect(last('admin')).toMatchObject({ remainingMs: 15_000, running: false, phase: 'revealed' });
  jest.advanceTimersByTime(20_000);
  expect(named('year_next')).toHaveLength(0);

  await report(12_000, false);
  room.paused = false;
  jest.advanceTimersByTime(20_000);
  expect(named('year_next')).toHaveLength(0);

  await report(12_000);
  jest.advanceTimersByTime(100);
  expect(last('admin')).toMatchObject({ remainingMs: 15_000, running: true });
  jest.advanceTimersByTime(14_900);
  expect(named('year_next')).toHaveLength(0);
  jest.advanceTimersByTime(100);
  as('admin')('year_next');
  jest.advanceTimersByTime(20_000);
  expect(named('year_next')).toEqual([{ target: 'admin', name: 'year_next', payload: { roundId: id } }]);
});

test('lets only the admin stay on this track or advance without skipping twice', async () => {
  start('1984', { lyrics: null });
  await report(10_000);
  as('admin')('year_reveal');
  as('Aline')('year_stay');
  as('Aline')('year_next');
  as('admin')('year_stay', { roundId: 'old-round' });
  expect(last('admin').remainingMs).toBe(15_000);
  expect(named('year_next')).toHaveLength(0);

  as('admin')('year_stay');
  expect(last('admin').remainingMs).toBeUndefined();
  jest.advanceTimersByTime(20_000);
  expect(named('year_next')).toHaveLength(0);
  as('admin')('year_next');
  as('admin')('year_next');
  jest.advanceTimersByTime(20_000);
  expect(named('year_next')).toHaveLength(1);
});

test('honors the room setting and stops the pending advance when the admin disables it', async () => {
  const room = start('1984', { lyrics: null, options: { yearAutoNext: false } });
  await report(10_000);
  as('admin')('year_reveal');
  jest.advanceTimersByTime(20_000);
  expect(named('year_next')).toHaveLength(0);
  expect(last('admin').remainingMs).toBeUndefined();

  as('Aline')('set_year_auto_next', { enabled: true });
  expect(room.options.yearAutoNext).toBe(false);
  as('admin')('set_year_auto_next', { enabled: true });
  expect(room.options.yearAutoNext).toBe(true);
  Room.resetMusicTrack(roomCode, { ...room.currentTrack });
  await report(10_000);
  as('admin')('year_reveal');
  expect(last('admin').remainingMs).toBe(15_000);
  as('admin')('set_year_auto_next', { enabled: false });
  jest.advanceTimersByTime(20_000);
  expect(named('year_next')).toHaveLength(0);
  expect(last('admin').remainingMs).toBeUndefined();
});

test('does not send an advance for a track the music player has already replaced', async () => {
  const room = start('1984', { lyrics: null });
  await report(10_000);
  as('admin')('year_reveal');
  Room.resetMusicTrack(roomCode, { ...room.currentTrack, id: 'next' });
  jest.advanceTimersByTime(20_000);
  expect(named('year_next')).toHaveLength(0);
});

test('lets only the admin correct the year, and recounts the points', async () => {
  jest.spyOn(Math, 'random').mockReturnValue(0.99);
  const room = start('1984', { lyrics: null, spotify: 2011 });
  await report(10_000);
  expect(last('admin')).toMatchObject({ year: 1984, doubtful: true, yearSources: { spotify: 2011, itunes: 1984 } });
  expect(last(roomCode).yearSources).toBeUndefined();
  const back = { id: 'Aline', emit: jest.fn() };
  sendYearRound(back as unknown as Socket, roomCode);
  expect(back.emit).toHaveBeenCalledWith('year_round', expect.objectContaining({ yearSources: undefined }));
  as('Aline')('year_answer', { year: 1984 });
  as('Bruno')('year_answer', { year: 1974 });
  as('admin')('year_reveal');
  expect(last(roomCode).yearSources).toBeUndefined();
  expect(scores()).toEqual([10, 0, 4]);
  room.players.Aline.score += 5;
  expect(as('Aline')('year_set', { year: 1974 })).toHaveProperty('error');
  expect(as('admin')('year_set', { year: 12 })).toHaveProperty('error');
  expect(as('admin')('year_set', { year: 1975 })).toEqual({ success: true });
  expect(scores()).toEqual([6, 9, 0]);
  expect(last('admin')).toMatchObject({ year: 1975, doubtful: false, yearSources: undefined });
  expect(last(roomCode)).toMatchObject({ year: 1975, results: [{ pseudo: 'Bruno' }, { pseudo: 'Aline' }, { pseudo: 'Chloé' }] });
});

test('scores the shared starting year as a normal answer for an untouched slider', async () => {
  jest.spyOn(Math, 'random').mockReturnValue(0.58);
  const room = start('1982', { lyrics: null });
  await report(10_000);
  const opening = last(roomCode);
  expect(opening).toMatchObject({ id: expect.any(String), startYear: 1982 });
  expect(opening.year).toBeUndefined();
  const back = { id: 'Bruno', emit: jest.fn() };
  sendYearRound(back as unknown as Socket, roomCode);
  expect(back.emit).toHaveBeenCalledWith('year_round', expect.objectContaining({ id: opening.id, startYear: opening.startYear }));

  expect(as('Aline')('year_answer', { year: 1982 })).toEqual({ success: true });
  room.players.Chloé.disconnected = true;
  as('admin')('year_reveal');
  expect(scores()).toEqual([10, 10, 0]);
  expect(last(roomCode).results).toEqual([
    { pseudo: 'Aline', year: 1982, points: 10 },
    { pseudo: 'Bruno', year: 1982, points: 10 },
  ]);
  as('admin')('year_set', { year: 1990 });
  expect(scores()).toEqual([2, 2, 0]);
  as('admin')('year_set', { year: 2000 });
  expect(scores()).toEqual([0, 0, 0]);
});

test.each(['1940', '2000'])('draws the same starting position independently of a track from %s', async date => {
  jest.spyOn(Math, 'random').mockReturnValue(0.5);
  start(date, { lyrics: null });
  await report(10_000);
  expect(last(roomCode).startYear).toBe(1980);
});

test('keeps the starting year and choices if the admin corrects the year during the round', async () => {
  jest.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValue(0.99);
  start('1956', { lyrics: null });
  await report(10_000);
  expect(last(roomCode).startYear).toBe(1970);
  as('Aline')('year_answer', { year: 1970 });
  as('admin')('year_set', { year: 1970 });
  expect(last(roomCode).startYear).toBe(1970);
  as('admin')('year_reveal');
  expect(last(roomCode).results).toEqual([
    { pseudo: 'Aline', year: 1970, points: 10 },
    { pseudo: 'Bruno', year: 1970, points: 10 },
    { pseudo: 'Chloé', year: 1970, points: 10 },
  ]);
});

test('draws a new starting year and rejects a delayed answer from the previous round', async () => {
  jest.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(0.99);
  const room = start('2000', { lyrics: null });
  await report(10_000);
  const first = last(roomCode);
  expect(first.startYear).toBe(1970);

  Room.resetMusicTrack(roomCode, { ...room.currentTrack });
  await report(10_000);
  const second = last(roomCode);
  expect(second.startYear).toBe(1990);
  expect(second.id).not.toBe(first.id);
  expect(as('Aline')('year_answer', { roundId: first.id, year: 2000 })).toHaveProperty('error');
  as('admin')('year_reveal');
  expect(last(roomCode).results).toMatchObject([
    { pseudo: 'Aline', year: second.startYear, points: 0 },
    { pseudo: 'Bruno', year: second.startYear, points: 0 },
    { pseudo: 'Chloé', year: second.startYear, points: 0 },
  ]);
  expect(scores()).toEqual([0, 0, 0]);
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
  await expect(year('1984', 2010)).resolves.toEqual({ year: 1984, doubtful: true, yearSources: { spotify: 2010, itunes: 1984 } });
  await expect(year('2000', 1984)).resolves.toEqual({ year: 1984, doubtful: true, yearSources: { spotify: 1984, itunes: 2000 } });
  await expect(year('1984', 1984)).resolves.toEqual({ year: 1984, doubtful: false });
  await expect(year(null, 1984)).resolves.toEqual({ year: 1984, doubtful: false });
  await expect(year(null)).resolves.toBeNull();
  jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('hors ligne'));
  await expect(releaseYear({ artist: 'Les Testeurs', title: 'Panne', releaseYear: 1984 })).resolves.toEqual({ year: 1984, doubtful: false });
});
