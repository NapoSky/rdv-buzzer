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
