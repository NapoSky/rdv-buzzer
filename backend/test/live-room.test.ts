import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import initializeSockets = require('../src/socket');
import logger = require('../src/utils/logger');
import type { Player } from '../src/types/game';

const secret = 'local-test-app-secret';
const clients: Socket[] = [];
let server: ReturnType<typeof initializeSockets>;
let url: string;
const previousSecret = process.env.APP_SECRET;

function openClient() {
  const socket = connect(url, { transports: ['websocket'], reconnection: false });
  clients.push(socket);
  return socket;
}

function event<T>(socket: Socket, name: string) {
  return new Promise<T>((resolve, reject) => {
    const listener = (data: T) => {
      clearTimeout(timer);
      resolve(data);
    };
    const timer = setTimeout(() => {
      socket.off(name, listener);
      reject(new Error(`Missing Socket.IO event: ${name}`));
    }, 3_000);
    socket.once(name, listener);
  });
}

beforeAll(async () => {
  jest.spyOn(logger, 'info').mockImplementation(() => {});
  jest.spyOn(logger, 'warn').mockImplementation(() => {});
  process.env.APP_SECRET = secret;
  const app = jest.requireActual<typeof import('../src/app')>('../src/app');
  const http = createServer(app);
  server = initializeSockets(http);
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
});

afterAll(async () => {
  for (const socket of clients) socket.disconnect();
  await server?.close();
  jest.restoreAllMocks();
  if (previousSecret === undefined) delete process.env.APP_SECRET;
  else process.env.APP_SECRET = previousSecret;
});

test('preserves the REST and Socket.IO contracts for a complete room session', async () => {
  const admin = openClient();
  const player = openClient();
  const spectator = openClient();

  const { roomCode } = await admin.timeout(3_000).emitWithAck('create_room', {
    roomType: 'Standard',
    saveRoom: false,
    spotifyEnabled: false,
  });
  expect(roomCode).toEqual(expect.any(String));

  const adminState = await admin.timeout(3_000).emitWithAck('join_room', {
    roomCode, pseudo: 'Admin', isAdmin: true,
  });
  expect(adminState.adminPresent).toBe(true);

  const state = await player.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo: 'Aline' });
  expect(state.players[player.id]).toMatchObject({ pseudo: 'Aline', score: 0 });

  const spectatorState = event<{ players: Record<string, Player> }>(spectator, 'spectator_room_data');
  spectator.emit('join_as_spectator', { roomCode });
  expect((await spectatorState).players[player.id]).toMatchObject({ pseudo: 'Aline', connected: true });

  const buzz = event<{ buzzedBy: string }>(spectator, 'buzzed');
  const accepted = await player.timeout(3_000).emitWithAck('buzz', { roomCode, pseudo: 'Aline', clientTimestamp: Date.now() });
  expect(accepted.received).toBe(true);
  expect((await buzz).buzzedBy).toBe('Aline');

  const scores = event<Record<string, Player>>(spectator, 'update_players');
  admin.emit('adjust_score', { roomCode, playerId: player.id, adjustment: 5 });
  expect((await scores)[player.id].score).toBe(5);

  const headers = { Authorization: `Bearer ${secret}` };
  const rooms = await fetch(`${url}/api/rooms/list`, { headers });
  expect(rooms.status).toBe(200);
  expect(await rooms.json()).toHaveProperty(roomCode);
  const spotify = await fetch(`${url}/api/spotify/status/${roomCode}`, { headers });
  expect(spotify.status).toBe(200);
  expect(await spotify.json()).toEqual({ connected: false });

  const closed = event<{ dataSaved: boolean }>(player, 'room_closed');
  expect(await admin.timeout(3_000).emitWithAck('close_room', { roomCode })).toEqual({ success: true, dataSaved: false });
  expect(await closed).toEqual({ dataSaved: false });
}, 20_000);

test('publishes ordered pause, judgment, penalty and reset transitions to the three roles', async () => {
  const admin = openClient();
  const player = openClient();
  const spectator = openClient();
  const { roomCode } = await admin.timeout(3_000).emitWithAck('create_room', {
    roomType: 'Titre/Artiste',
    penaltyDelay: 0.4,
    saveRoom: false,
    spotifyEnabled: false,
  });
  await admin.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo: 'Admin', isAdmin: true });
  await player.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo: 'Aline' });
  const spectatorJoined = event(spectator, 'spectator_room_data');
  spectator.emit('join_as_spectator', { roomCode });
  await spectatorJoined;

  const views = [admin, player, spectator];
  const packets = views.map(() => [] as string[]);
  views.forEach((socket, index) => socket.onAny(name => packets[index].push(name)));
  const flush = () => Promise.all(views.map(socket => socket.timeout(3_000).emitWithAck('time_sync', Date.now())));

  async function step(
    action: () => void,
    finalEvent: string,
    expected: string[][],
    playerFinalEvent = finalEvent,
  ) {
    // Each acknowledgement follows the preceding broadcasts on its own socket.
    await flush();
    for (const list of packets) list.length = 0;
    const complete = views.map((socket, index) => event(socket, index === 1 ? playerFinalEvent : finalEvent));
    action();
    await Promise.all(complete);
    expect(packets).toEqual(expected);
  }

  try {
    await step(() => admin.emit('pause_game', { roomCode, pause: true }), 'game_paused',
      views.map(() => ['game_paused']));
    const paused = await player.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo: 'Aline' });
    expect(paused).toMatchObject({ paused: true, firstBuzzPlayer: null });
    await step(() => admin.emit('reset_buzzer', { roomCode }), 'reset_buzzer',
      views.map(() => ['update_players', 'reset_buzzer']));
    await step(() => admin.emit('pause_game', { roomCode, pause: false }), 'update_players',
      views.map(() => ['game_paused', 'admin_connected', 'update_players']));

    await step(() => player.emit('buzz', { roomCode, clientTimestamp: Date.now() }, () => {}),
      'player_buzzed', views.map(() => ['buzzed', 'player_buzzed']));

    const penaltyEnded = event(player, 'buzzer_enabled');
    const beforeReset = ['update_players', 'spectator_room_data', 'judge_answer', 'update_players'];
    const roomJudgment = [...beforeReset, 'reset_buzzer'];
    await step(() => admin.emit('judge_response', { roomCode, playerId: player.id, judgment: 'incorrect' }),
      'reset_buzzer', [roomJudgment, [...beforeReset, 'buzzer_disabled', 'reset_buzzer'], roomJudgment]);
    await penaltyEnded;
    await flush();
    expect(packets).toEqual([
      [...roomJudgment, 'update_players'],
      [...beforeReset, 'buzzer_disabled', 'reset_buzzer', 'update_players', 'buzzer_enabled'],
      [...roomJudgment, 'update_players'],
    ]);

    for (const [judgment, artistFound, titleFound] of [
      ['correct_artist', true, false],
      ['correct_title', true, true],
    ] as const) {
      await step(() => player.emit('buzz', { roomCode, clientTimestamp: Date.now() }, () => {}),
        'player_buzzed', views.map(() => ['buzzed', 'player_buzzed']));
      const judged = event(spectator, 'judge_answer');
      await step(() => admin.emit('judge_response', { roomCode, playerId: player.id, judgment }),
        'reset_buzzer', views.map(() => roomJudgment));
      expect(await judged).toMatchObject({ artistFound, titleFound });
    }

    const solved = await player.timeout(3_000).emitWithAck('buzz', { roomCode });
    expect(solved).toMatchObject({ lateAttempt: true });
    await step(() => admin.emit('pause_game', { roomCode, pause: true }), 'game_paused',
      views.map(() => ['game_paused']));
    const question = event(spectator, 'spectator_room_data');
    await step(() => admin.emit('next_question', { roomCode }), 'spectator_room_data',
      views.map(() => ['next_question', 'update_players', 'spectator_room_data']));
    expect(await question).toMatchObject({ artistFound: false, titleFound: false, buzzedBy: '', paused: true });
    const pausedBuzz = await player.timeout(3_000).emitWithAck('buzz', { roomCode });
    expect(pausedBuzz).toMatchObject({ error: expect.stringMatching(/pause/) });
  } finally {
    await admin.timeout(3_000).emitWithAck('close_room', { roomCode });
  }
}, 20_000);

test('restores a player score and current pause state on a new transport', async () => {
  const admin = openClient();
  const player = openClient();
  const { roomCode } = await admin.timeout(3_000).emitWithAck('create_room', {
    roomType: 'Standard',
    saveRoom: false,
  });
  await admin.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo: 'Admin', isAdmin: true });
  const identity = { roomCode, pseudo: 'Aline' };
  await player.timeout(3_000).emitWithAck('join_room', identity);
  const oldId = player.id;

  try {
    const scored = event<Record<string, Player>>(player, 'update_players');
    admin.emit('adjust_score', { roomCode, playerId: oldId, adjustment: 13 });
    expect((await scored)[oldId].score).toBe(13);

    const playerDisconnected = event<Record<string, Player>>(admin, 'update_players');
    player.io.engine.close();
    expect((await playerDisconnected)[oldId].disconnected).toBe(true);

    const paused = event<{ paused: boolean }>(admin, 'game_paused');
    admin.emit('pause_game', { roomCode, pause: true });
    expect(await paused).toEqual({ paused: true });

    player.connect();
    const snapshot = await player.timeout(3_000).emitWithAck('join_room', identity);
    expect(player.id).not.toBe(oldId);
    expect(snapshot).toMatchObject({ paused: true, adminPresent: true, firstBuzzPlayer: null });
    expect(snapshot.players).not.toHaveProperty(oldId);
    expect(Object.values(snapshot.players).filter((entry: Player) => entry.pseudo === 'Aline')).toEqual([
      expect.objectContaining({ score: 13, disconnected: false }),
    ]);
    expect(await player.timeout(3_000).emitWithAck('buzz', { roomCode })).toMatchObject({
      error: expect.stringMatching(/pause/),
    });
  } finally {
    await admin.timeout(3_000).emitWithAck('close_room', { roomCode });
  }
});
