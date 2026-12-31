import type { Server, Socket } from 'socket.io';
import roomModule = require('../src/models/Room');
import logger = require('../src/utils/logger');
import { attachYouTubeHandlers, parseYouTubeTitle } from '../src/services/youtubeService';

const { Room, defaultRoomOptions } = roomModule;
const roomCode = 'YTTEST';
const playlistId = 'PLtestPlaylist0001';
const emit = jest.fn();
// `emit` ne voit que l'envoi à l'admin, pas la copie masquée des autres
const server = { to: () => ({ emit, except: () => ({ emit: () => {} }) }) } as unknown as Server;

function client(id: string) {
  const handlers: Record<string, (data: object, reply: (response: object) => void) => void> = {};
  attachYouTubeHandlers({ id, on: (event, handler) => { handlers[event] = handler; } } as unknown as Socket, server);
  return (event: string, data: object = {}) =>
    new Promise<object>(resolve => handlers[event]({ roomCode, ...data }, resolve));
}

const track = (videoId: string, position: number) => ({ videoId, playlistId, position, total: 3 });
const published = () => emit.mock.calls.filter(([event]) => event === 'music_track_changed');

beforeEach(() => {
  jest.spyOn(logger, 'info').mockImplementation(() => {});
  jest.spyOn(Room, 'persistToRedis').mockResolvedValue(undefined as never);
  jest.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const url = decodeURIComponent(String(input));
    // The first video answers last, to reproduce a skip during the lookup.
    if (url.includes('aaaaaaaaaaa')) await new Promise(resolve => setTimeout(resolve, 30));
    const title = url.includes('playlist?') ? 'Ma playlist' : `Daft Punk - ${url.includes('aaaaaaaaaaa') ? 'Un' : 'Deux'}`;
    return Response.json({ title, author_name: 'Daft Punk', thumbnail_url: 'https://i.ytimg.com/x.jpg' });
  });
  Room.create(roomCode, 'admin', { ...defaultRoomOptions });
  emit.mockClear();
});

afterEach(() => jest.restoreAllMocks());

test('only the room admin can drive the player', async () => {
  await expect(client('intruder')('youtube_start')).resolves.toEqual({ error: 'Non autorisé' });
  expect(Room.get(roomCode).options.musicProvider).toBeUndefined();
});

test('publishes the track once, so resuming after a buzz keeps the buzzers', async () => {
  const admin = client('admin');
  await admin('youtube_start');
  await admin('youtube_track', track('bbbbbbbbbbb', 2));
  expect(Room.get(roomCode).currentTrack).toMatchObject({
    artist: 'Daft Punk',
    title: 'Deux',
    playlistInfo: { name: 'Ma playlist', position: 2, total: 3, remaining: 1 },
  });

  Room.get(roomCode).firstBuzz = 'player';
  const penalty = { remainingMs: 4000, duration: 5000, isPenalty: true, frozen: false };
  Room.addPlayer(roomCode, 'other', { pseudo: 'Bob', score: 0, isAdmin: false, buzzed: true, disconnected: false, penalty });
  await admin('youtube_track', track('bbbbbbbbbbb', 2));
  expect(published()).toHaveLength(1);
  expect(Room.get(roomCode).firstBuzz).toBe('player');
  expect(Room.get(roomCode).players.other.penalty).toBe(penalty);

  await admin('youtube_track', track('ccccccccccc', 3));
  expect(published()).toHaveLength(2);
  expect(Room.get(roomCode).players.other).not.toHaveProperty('penalty');
});

test('drops a slow lookup overtaken by a skip', async () => {
  const admin = client('admin');
  await admin('youtube_start');
  await Promise.all([
    admin('youtube_track', track('aaaaaaaaaaa', 1)),
    admin('youtube_track', track('bbbbbbbbbbb', 2)),
  ]);
  expect(published()).toHaveLength(1);
  expect(Room.get(roomCode).currentTrack.id).toBe('bbbbbbbbbbb');
});

test('publishes the player pause and resume even when the game is paused', async () => {
  const admin = client('admin');
  await admin('youtube_start');
  const videoId = 'bbbbbbbbbbb';
  await admin('youtube_track', track(videoId, 2));
  const room = Room.get(roomCode);
  room.currentTrack.given = true;
  room.paused = true;
  const publicId = Room.getPublicTrack(roomCode).id;
  jest.spyOn(Date, 'now').mockReturnValue(10_000);
  const position = { videoId, durationMs: 180_000, positionMs: 12_500 };

  await admin('youtube_playback', { ...position, playing: true });
  emit.mockClear();
  await admin('youtube_playback', { ...position, playing: false });
  await admin('youtube_playback', { ...position, playing: false });
  await admin('youtube_playback', { ...position, playing: true });

  expect(emit.mock.calls).toEqual([
    ['music_playback', { trackId: publicId, durationMs: 180_000, positionMs: 12_500, playing: false }],
    ['music_playback', { trackId: publicId, durationMs: 180_000, positionMs: 12_500, playing: true }],
  ]);
});

test.each([
  ['Daft Punk - One More Time (Official Video)', 'Daft Punk', 'Daft Punk', 'One More Time'],
  ['Angèle – Balance ton quoi [CLIP OFFICIEL]', 'AngeleVEVO', 'Angèle', 'Balance ton quoi'],
  ['Around the World - Remix', 'Daft Punk - Topic', 'Daft Punk', 'Around the World - Remix'],
  ['Zombie (Acoustic)', 'The Cranberries', 'The Cranberries', 'Zombie (Acoustic)'],
])('splits "%s"', (raw, author, artist, title) => {
  expect(parseYouTubeTitle(raw, author)).toEqual({ artist, title });
});
