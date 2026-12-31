import roomModule = require('../src/models/Room');
import logger = require('../src/utils/logger');
import spotifyConfig = require('../src/config/spotify');
import spotify = require('../src/services/spotifyService');
import sockets = require('../src/socket');

const { Room, defaultRoomOptions } = roomModule;
const roomCode = 'SPTEST';
const api = {
  setAccessToken: () => {},
  setRefreshToken: () => {},
  getMe: jest.fn(async () => ({ body: { id: 'owner' } })),
  skipToNext: jest.fn(async () => {}),
  skipToPrevious: jest.fn(async () => {}),
  seek: jest.fn(async () => {}),
  pause: jest.fn(async () => {}),
  play: jest.fn(async () => {}),
  getAccessToken: () => 'a',
  search: jest.fn(async () => ({ body: { best_match: { items: [{ type: 'playlist' }] }, playlists: { items: [null, { id: 'officielle', name: 'Top', owner: { id: 'spotify' } }, { id: 'p1', name: 'Désigné coupable', owner: { id: 'quelqu’un' } }] }, tracks: { items: [
    { id: 's1', name: 'Titre', artists: [{ name: 'A' }, { name: 'B' }], duration_ms: 1000, album: { images: [{ url: 'grande' }, { url: 'moyenne' }] } },
    { id: 's2', name: 'Bloqué', artists: [], duration_ms: 1000, is_playable: false, album: { images: [] } },
  ] } } })),
  getMyCurrentPlaybackState: jest.fn(async () => ({
    body: {
      is_playing: true, progress_ms: 10_000, currently_playing_type: 'track',
      item: { id: 't1', name: 'N', artists: [], album: { images: [] }, duration_ms: 180_000 },
    },
  })),
};

beforeEach(async () => {
  jest.spyOn(logger, 'info').mockImplementation(() => {});
  jest.spyOn(logger, 'error').mockImplementation(() => {});
  jest.spyOn(spotifyConfig, 'createApi').mockReturnValue(api as never);
  Room.create(roomCode, 'admin', { ...defaultRoomOptions, musicProvider: 'spotify' });
  await spotify.storeTokenForRoom(roomCode, { accessToken: 'a', refreshToken: 'r' });
});

afterEach(() => {
  spotify.removeTokenForRoom(roomCode);
  jest.restoreAllMocks();
});

test('skips both ways and reports a missing device', async () => {
  await expect(spotify.skipToNext(roomCode)).resolves.toEqual({ success: true });
  await expect(spotify.skipToPrevious(roomCode)).resolves.toEqual({ success: true });
  expect(api.skipToNext).toHaveBeenCalledTimes(1);
  expect(api.skipToPrevious).toHaveBeenCalledTimes(1);

  await expect(spotify.seekPlayback(roomCode, 42_000)).resolves.toEqual({ success: true });
  expect(api.seek).toHaveBeenCalledWith(42_000);

  api.skipToNext.mockRejectedValueOnce({ statusCode: 404 });
  await expect(spotify.skipToNext(roomCode)).resolves.toMatchObject({ success: false, error: 'NO_ACTIVE_DEVICE' });

  api.skipToNext.mockRejectedValueOnce(Object.assign(new Error('Too many requests'), { statusCode: 429 }));
  await expect(spotify.skipToNext(roomCode)).resolves.toEqual({ success: false, error: 'Too many requests' });
});

test('searches the catalogue and plays one track from a position', async () => {
  await expect(spotify.searchTracks(roomCode, 'titre')).resolves.toEqual({
    tracks: [{ id: 's1', title: 'Titre', artist: 'A, B', durationMs: 1000, artworkUrl: 'moyenne' }], more: false,
    playlist: { id: 'p1', name: 'Désigné coupable' }, playlistFirst: true,
  });
  expect(api.search).toHaveBeenLastCalledWith('titre', ['track', 'playlist'], { limit: 10, offset: 0, best_match: true });
  api.search.mockRejectedValueOnce(Object.assign(new Error('Too many requests'), { statusCode: 429, headers: { 'retry-after': '7' } }));
  await expect(spotify.searchTracks(roomCode, 'titre', 10)).resolves.toEqual({ error: 'RATE_LIMITED', retryAfterMs: 7_000 });
  expect(api.search).toHaveBeenLastCalledWith('titre', ['track'], { limit: 10, offset: 10 });
  await expect(spotify.searchTracks('AUTRE', 'titre')).resolves.toEqual({ error: 'NOT_AUTHENTICATED' });
  await expect(spotify.playTrack(roomCode, 's1', 41_000)).resolves.toEqual({ success: true });
  expect(api.play).toHaveBeenCalledWith({ uris: ['spotify:track:s1'], position_ms: 41_000 });
});

test('reads the first eight playable tracks of a public playlist', async () => {
  const track = (id: string, more = {}) => ({ item: { id, type: 'track', name: id, artists: [{ name: 'A' }], duration_ms: 1000, album: { images: [] }, ...more } });
  const request = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ items: [
    { item: null }, null, track('podcast', { type: 'episode' }), track('local', { is_local: true }), track('bloqué', { is_playable: false }),
    ...Array.from({ length: 10 }, (_, i) => track(`t${i}`)),
  ] }));
  const answer = await spotify.playlistTracks(roomCode, 'p1');
  expect('tracks' in answer && answer.tracks.map(({ id }) => id)).toEqual(['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7']);
  expect(request.mock.calls[0][0]).toBe('https://api.spotify.com/v1/playlists/p1/items?limit=20');
  request.mockResolvedValueOnce(new Response('', { status: 404 }));
  expect(await spotify.playlistTracks(roomCode, 'p1')).toHaveProperty('error');
});

test('dates the playback position halfway through the Spotify round trip', async () => {
  jest.spyOn(sockets, 'getIO').mockReturnValue({ to: () => ({ emit: () => {} }) } as never);
  const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
  const answer = await api.getMyCurrentPlaybackState();
  api.getMyCurrentPlaybackState.mockImplementationOnce(async () => {
    now.mockReturnValue(1_400);
    return answer;
  });

  await spotify.checkAndNotifyTrackChange(roomCode);

  expect(Room.get(roomCode).playback.at).toBe(1_200);
});

test('sends the playback state to the admin only', async () => {
  const sent: unknown[][] = [];
  jest.spyOn(sockets, 'getIO').mockReturnValue({
    to: (target: string) => ({ emit: (event: string, data: unknown) => sent.push([target, event, data]) }),
  } as never);

  await spotify.checkAndNotifyTrackChange(roomCode);

  expect(sent.filter(([, event]) => event === 'spotify_status')).toEqual([['admin', 'spotify_status', { action: 'playing' }]]);
});

test('shares successful playback controls immediately with the karaoke', async () => {
  const emit = jest.fn();
  jest.spyOn(sockets, 'getIO').mockReturnValue({ to: () => ({ emit, except: () => ({ emit }) }) } as never);
  const now = jest.spyOn(Date, 'now').mockReturnValue(10_000);
  await spotify.checkAndNotifyTrackChange(roomCode);
  Room.get(roomCode).trackIsFullyFound = true;
  const trackId = Room.getPublicTrack(roomCode).id;

  now.mockReturnValue(12_000);
  api.pause.mockRejectedValueOnce({ statusCode: 404 });
  await expect(spotify.pausePlayback(roomCode)).resolves.toMatchObject({ success: false });
  expect(Room.get(roomCode).playback.playing).toBe(true);

  await expect(spotify.pausePlayback(roomCode)).resolves.toEqual({ success: true });
  now.mockReturnValue(18_000);
  await expect(spotify.resumePlayback(roomCode)).resolves.toEqual({ success: true });

  expect(emit.mock.calls.filter(([event]) => event === 'music_playback')).toEqual([
    ['music_playback', { trackId, durationMs: 180_000, positionMs: 12_000, playing: false }],
    ['music_playback', { trackId, durationMs: 180_000, positionMs: 12_000, playing: true }],
  ]);
});
