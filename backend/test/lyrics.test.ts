import roomModule = require('../src/models/Room');
import logger = require('../src/utils/logger');
import { cleanTitle, lyricsDetail, roomLyrics, selectLyrics } from '../src/services/lyricsService';

const { Room, defaultRoomOptions } = roomModule;
const roomCode = 'LYRICS';

const record = (duration: number, extra = {}) => ({
  trackName: 'Ma Chanson', artistName: 'Les Testeurs', duration, instrumental: false,
  plainLyrics: 'un\n\ndeux', syncedLyrics: '[00:10.50] un\n[00:05.00][00:20.00] refrain', ...extra,
});

function playing(title: string, records: object[]) {
  Room.create(roomCode, 'admin', { ...defaultRoomOptions, musicProvider: 'youtube' });
  Room.resetMusicTrack(roomCode, { id: 'video', artist: 'Les Testeurs', title });
  return jest.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(records));
}

beforeEach(() => {
  jest.spyOn(logger, 'warn').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test('gives nothing away until the track is fully found', async () => {
  const fetch = playing('Ma Chanson', [record(200)]);
  Room.updateTrackFoundStatus(roomCode, true, false);
  await expect(roomLyrics(roomCode)).resolves.toEqual({ lyrics: null, playback: null });
  expect(fetch).not.toHaveBeenCalled();

  Room.updateTrackFoundStatus(roomCode, true, true);
  Room.get(roomCode).playback = { trackId: 'video', positionMs: 8000, durationMs: 201000, playing: false, at: 0 };
  await expect(roomLyrics(roomCode)).resolves.toEqual({
    lyrics: {
      synced: true,
      lines: [{ timeMs: 5000, text: 'refrain' }, { timeMs: 10500, text: 'un' }, { timeMs: 20000, text: 'refrain' }],
    },
    playback: { positionMs: 8000, durationMs: 201000, playing: false },
  });
});

test('gives nothing once the admin has turned lyrics off', async () => {
  const fetch = playing('Ma Chanson', [record(200)]);
  Room.updateTrackFoundStatus(roomCode, true, true);
  Room.get(roomCode).options.lyricsEnabled = false;
  await expect(roomLyrics(roomCode)).resolves.toEqual({ lyrics: null, playback: null });
  expect(fetch).not.toHaveBeenCalled();
});

test('tells the admin how detailed the lyrics are, even before the reveal', async () => {
  playing('Ma Chanson', [record(200)]);
  await expect(lyricsDetail(roomCode)).resolves.toBe('lines');
});

test('ignores another song returned by the search', async () => {
  playing('Autre titre', [record(200)]);
  Room.updateTrackFoundStatus(roomCode, true, true);
  await expect(roomLyrics(roomCode)).resolves.toMatchObject({ lyrics: null });
});

test('drops the timestamps of a version with a different length', () => {
  expect(selectLyrics([record(200)], 260000)).toEqual({ synced: false, lines: [{ text: 'un' }, { text: 'deux' }] });
  expect(selectLyrics([record(200), record(259, { syncedLyrics: '[00:01.00] edit' })], 260000))
    .toEqual({ synced: true, lines: [{ timeMs: 1000, text: 'edit' }] });
});

test('keeps the timing most records agree on, with its word timings', () => {
  const lyricsfile = `version: '1.0'
lines:
- text: un deux
  start_ms: 13400
  end_ms: 15000
  words:
  - text: 'un '
    start_ms: 13400
  - text: deux
    start_ms: 14100
`;
  const at = (stamp: string, extra = {}) => record(200, { syncedLyrics: `[${stamp}] un deux\n[00:15.00]`, ...extra });
  const outlier = at('00:03.00', { hasWordSync: true, lyricsfile: lyricsfile.replace(/13400/g, '3000') });
  const agreeing = [at('00:13.50'), at('00:13.40', { hasWordSync: true, lyricsfile })];

  expect(selectLyrics([outlier, ...agreeing], 200000).lines).toEqual([{
    timeMs: 13400,
    text: 'un deux',
    words: [{ timeMs: 13400, endMs: 14100, text: 'un ' }, { timeMs: 14100, endMs: 15000, text: 'deux' }],
  }, { timeMs: 15000, text: '' }]);
});

test('skips timestamps copied from a longer version under the right duration', () => {
  const copied = record(200, { syncedLyrics: '[00:10.00] trop tard\n[04:10.00] bien après la fin' });
  expect(selectLyrics([copied, record(201, { syncedLyrics: '[00:05.00] juste' })], 200000))
    .toEqual({ synced: true, lines: [{ timeMs: 5000, text: 'juste' }] });
  expect(selectLyrics([copied], 200000)).toMatchObject({ synced: false });
});

// La pause est globale au service : ce test avance l'horloge au-delà avant de rendre la main
test.each([429, 503])('leaves lrclib alone for as long as a %i asks, whatever the track', async status => {
  jest.useFakeTimers({ now: Date.now() + status * 1000000 });
  jest.spyOn(Math, 'random').mockReturnValue(0);
  const fetch = playing(`Refusée ${status}`, []);
  fetch.mockImplementation(async () => new Response('', { status, headers: { 'Retry-After': '120' } }));
  await expect(lyricsDetail(roomCode)).rejects.toThrow(String(status));

  Room.resetMusicTrack(roomCode, { id: 'next', artist: 'Les Testeurs', title: `Suivante ${status}` });
  fetch.mockImplementation(async () => Response.json([record(200, { trackName: `Suivante ${status}` })]));
  await jest.advanceTimersByTimeAsync(119000);
  await expect(lyricsDetail(roomCode)).rejects.toThrow('pause');
  expect(fetch).toHaveBeenCalledTimes(1);

  await jest.advanceTimersByTimeAsync(1000);
  await expect(lyricsDetail(roomCode)).resolves.toBe('lines');
  jest.useRealTimers();
});

test.each([
  ['Ma Chanson - Remastered 2011', 'Ma Chanson'],
  ['Ma Chanson (feat. Quelqu\'un)', 'Ma Chanson'],
  ['Ma Chanson (Reprise du soir)', 'Ma Chanson (Reprise du soir)'],
])('cleans "%s" before searching', (raw, expected) => {
  expect(cleanTitle(raw)).toBe(expected);
});
