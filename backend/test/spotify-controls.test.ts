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
