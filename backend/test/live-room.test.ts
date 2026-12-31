import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import initializeSockets = require('../src/socket');
import logger = require('../src/utils/logger');
import roomModule = require('../src/models/Room');
import { login, verifyToken } from '../src/services/authService';
import type { Player } from '../src/types/game';

const testEnv = { APP_SECRET: 'local-test-app-secret', ADMIN_PASSWORD: 'boss', OPERATOR_PASSWORD: 'helper' };
let token: string;
const clients: Socket[] = [];
let server: ReturnType<typeof initializeSockets>;
let url: string;
const previousEnv = { ...process.env };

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
  Object.assign(process.env, testEnv);
  token = await login(testEnv.ADMIN_PASSWORD);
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
  process.env = previousEnv;
});

test('preserves the REST and Socket.IO contracts for a complete room session', async () => {
  const admin = openClient();
  const player = openClient();
  const spectator = openClient();

  const { roomCode } = await admin.timeout(3_000).emitWithAck('create_room', { token,
    roomType: 'Standard',
    saveRoom: false,
    spotifyEnabled: false,
  });
  expect(roomCode).toEqual(expect.any(String));

  const adminState = await admin.timeout(3_000).emitWithAck('join_room', {
    roomCode, pseudo: 'Admin', isAdmin: true, token,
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

  const options = event<{ lyricsWordByWord?: boolean }>(spectator, 'room_options_updated');
  admin.emit('set_lyrics_word_by_word', { roomCode, enabled: false });
  expect((await options).lyricsWordByWord).toBe(false);

  const headers = { Authorization: `Bearer ${token}` };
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
  const { roomCode } = await admin.timeout(3_000).emitWithAck('create_room', { token,
    roomType: 'Titre/Artiste',
    penaltyDelay: 0.4,
    saveRoom: false,
    spotifyEnabled: false,
  });
  await admin.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo: 'Admin', isAdmin: true, token });
  const { playerToken } = await player.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo: 'Aline' });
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
    const paused = await player.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo: 'Aline', playerToken });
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
      expect(await judged).toMatchObject({
        artistFound, titleFound, verdict: { pseudo: 'Aline', judgment, points: 10 },
      });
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
  const { roomCode } = await admin.timeout(3_000).emitWithAck('create_room', { token,
    roomType: 'Standard',
    saveRoom: false,
  });
  await admin.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo: 'Admin', isAdmin: true, token });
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
    // Sans preuve : la place d'un téléphone déconnecté est libre, une équipe peut changer d'appareil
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

test('keeps a seat only while its phone answers', async () => {
  const [admin, first, second, third] = [openClient(), openClient(), openClient(), openClient()];
  const { roomCode } = await admin.timeout(3_000).emitWithAck('create_room', { token, saveRoom: false });
  await admin.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo: 'Admin', isAdmin: true, token });
  const join = (socket: Socket, playerToken?: string) =>
    socket.timeout(5_000).emitWithAck('join_room', { roomCode, pseudo: 'Les 4', playerToken });

  try {
    const { playerToken } = await join(first);
    let answers = true;
    first.on('seat_check', (_data, ack) => { if (answers) ack(true); });
    expect(await join(second)).toEqual({ error: 'Ce pseudo est déjà pris' });

    // Batterie vide : la connexion paraît ouverte, mais plus personne ne répond
    answers = false;
    const evicted = event(first, 'seat_taken');
    const taken = await join(second);
    await evicted;
    expect(Object.values(taken.players).filter((entry: Player) => entry.pseudo === 'Les 4')).toHaveLength(1);

    second.on('seat_check', (_data, ack) => ack(true));
    // L'ancien téléphone ne reprend pas la place avec sa preuve périmée
    expect(await join(first, playerToken)).toEqual({ error: 'Ce pseudo est déjà pris' });
    // Le téléphone qui tient la place la retrouve dans un nouvel onglet
    expect(await join(third, taken.playerToken)).toMatchObject({ playerToken: taken.playerToken });
  } finally {
    await admin.timeout(3_000).emitWithAck('close_room', { roomCode });
  }
}, 20_000);

async function openScoredRoom(pseudo: string, score: number) {
  const admin = openClient();
  const player = openClient();
  const { roomCode } = await admin.timeout(3_000).emitWithAck('create_room', { token, saveRoom: true });
  await admin.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo: 'Admin', isAdmin: true, token });
  await player.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo });
  const updated = event<Record<string, Player>>(player, 'update_players');
  admin.emit('adjust_score', { roomCode, playerId: player.id, adjustment: score });
  expect((await updated)[player.id].score).toBe(score);
  return { admin, player, roomCode };
}

function closeWithRest(roomCode: string) {
  return fetch(`${url}/api/rooms/close`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ roomCode }),
  });
}

test('shares the result of overlapping REST and Socket.IO closes of the same room', async () => {
  const { admin, player, roomCode } = await openScoredRoom('Aline', 13);
  const ranking = jest.requireActual<typeof import('../src/models/Ranking')>('../src/models/Ranking');
  const roomService = jest.requireActual<typeof import('../src/services/roomService')>('../src/services/roomService');
  const closeRoom = roomService.closeRoom;
  let notifyBothCloses: () => void;
  const bothClosesStarted = new Promise<void>(resolve => { notifyBothCloses = resolve; });
  let finishSave: (saved: boolean) => void;
  const save = new Promise<boolean>(resolve => { finishSave = resolve; });
  const append = jest.spyOn(ranking, 'append').mockReturnValue(save);
  const close = jest.spyOn(roomService, 'closeRoom').mockImplementation((...args) => {
    const result = closeRoom(...args);
    if (close.mock.calls.length === 2) notifyBothCloses();
    return result;
  });

  try {
    const notification = event<{ dataSaved: boolean }>(player, 'room_closed');
    const socketClose = admin.timeout(3_000).emitWithAck('close_room', { roomCode });
    const restClose = closeWithRest(roomCode);
    await bothClosesStarted;
    finishSave(true);
    const [socketResult, restResult, notified] = await Promise.all([socketClose, restClose, notification]);
    expect(socketResult).toEqual({ success: true, dataSaved: true });
    expect(await restResult.json()).toEqual(socketResult);
    expect(notified).toEqual({ dataSaved: true });
    expect(append).toHaveBeenCalledTimes(1);
    expect(append).toHaveBeenCalledWith([expect.objectContaining({ pseudo: 'Aline', score: 13 })]);
  } finally {
    finishSave(false);
    close.mockRestore();
    append.mockRestore();
  }
});

// Run with REDIS_URL pointing at an empty test database and RDV_RANKING_TEST_REDIS=1.
const rankingIntegration = process.env.RDV_RANKING_TEST_REDIS === '1' ? test : test.skip;
rankingIntegration('preserves all scores when rooms close concurrently on Redis', async () => {
  if (!process.env.REDIS_URL) throw new Error('Ranking integration requires a dedicated REDIS_URL');
  const { client: redis } = jest.requireActual<typeof import('../src/config/db')>('../src/config/db');
  await redis.connect();
  try {
    expect(await redis.exists('globalRanking')).toBe(0);
    const previous = { pseudo: 'Historique', score: 1.2345678901234567, isAdmin: false, timestamp: '03-02-25' };
    await redis.set('globalRanking', JSON.stringify([previous]));
    const rooms = await Promise.all([
      openScoredRoom('Camille', 10),
      openScoredRoom('Dominique', 4),
      openScoredRoom('Camille', 7),
    ]);
    const results = await Promise.all(rooms.map(({ admin, roomCode }, index) => index % 2 === 0
      ? admin.timeout(3_000).emitWithAck('close_room', { roomCode })
      : closeWithRest(roomCode).then(response => response.json())));
    expect(results).toEqual(rooms.map(() => ({ success: true, dataSaved: true })));

    const response = await fetch(`${url}/api/ranking?raw=1`);
    const entries = await response.json();
    expect(entries).toHaveLength(4);
    expect(entries).toEqual(expect.arrayContaining([
      previous,
      expect.objectContaining({ pseudo: 'Camille', score: 10 }),
      expect.objectContaining({ pseudo: 'Dominique', score: 4 }),
      expect.objectContaining({ pseudo: 'Camille', score: 7 }),
    ]));
    expect(await redis.exists(rooms.map(({ roomCode }) => `room:${roomCode}`))).toBe(0);

    // Let an admin edit read the old array, then append a score before the edit can commit.
    const concurrent = await openScoredRoom('Morgan', 21);
    let notifyEdit: () => void;
    const editReachedRedis = new Promise<void>(resolve => { notifyEdit = resolve; });
    let resumeEdit: () => void;
    const appendFinished = new Promise<void>(resolve => { resumeEdit = resolve; });
    const evaluate = redis.eval.bind(redis);
    const holdEdit = jest.spyOn(redis, 'eval').mockImplementationOnce(async (...args) => {
      notifyEdit();
      await appendFinished;
      return evaluate(...args);
    });
    const edit = fetch(`${url}/api/ranking/modifyEntry`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ pseudo: previous.pseudo, entryIndex: 0, score: 9 }),
    });
    try {
      await Promise.race([editReachedRedis, edit.then(() => { throw Error('Expected a conditional ranking write'); })]);
      expect(await (await closeWithRest(concurrent.roomCode)).json()).toEqual({ success: true, dataSaved: true });
    } finally {
      resumeEdit();
      holdEdit.mockRestore();
    }
    expect(await (await edit).json()).toEqual({ success: true });
    expect(await (await fetch(`${url}/api/ranking`)).json()).toEqual([
      { pseudo: 'Morgan', score: 21 },
      { pseudo: 'Camille', score: 17 },
      { pseudo: 'Historique', score: 9 },
      { pseudo: 'Dominique', score: 4 },
    ]);
  } finally {
    await redis.quit();
  }
}, 15_000);

test('allows an admin to rejoin after disconnect without taking over an active admin', async () => {
  const admin = openClient();
  const player = openClient();
  const reconnecting = openClient();
  const { roomCode } = await admin.timeout(3_000).emitWithAck('create_room', { token, saveRoom: false });
  const identity = { roomCode, pseudo: 'Admin', isAdmin: true, token };
  await admin.timeout(3_000).emitWithAck('join_room', identity);
  await player.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo: 'Aline' });

  const refused = await reconnecting.timeout(3_000).emitWithAck('join_room', identity);
  expect(refused.error).toMatch(/administrateur est déjà actif/);

  const oldId = admin.id;
  const disconnected = event<Record<string, Player>>(player, 'update_players');
  admin.io.engine.close();
  expect((await disconnected)[oldId].disconnected).toBe(true);

  try {
    const snapshot = await reconnecting.timeout(3_000).emitWithAck('join_room', identity);
    expect(snapshot).toMatchObject({ adminPresent: true, paused: false });
    expect(snapshot.players).not.toHaveProperty(oldId);
    expect(snapshot.players[reconnecting.id]).toMatchObject({ pseudo: 'Admin', isAdmin: true, disconnected: false });

    // The timer for the disconnected socket must not clear the new admin.
    await new Promise(resolve => setTimeout(resolve, 1550));
    expect(await reconnecting.timeout(3_000).emitWithAck('join_room', identity)).toMatchObject({
      adminPresent: true, paused: false,
    });
  } finally {
    await reconnecting.timeout(3_000).emitWithAck('close_room', { roomCode });
  }
});

test('shares track changes and buzzer timing for a room using another music provider', async () => {
  const { musicProviders } = jest.requireActual<typeof import('../src/services/musicProviders')>('../src/services/musicProviders');
  const { publishMusicTrack } = jest.requireActual<typeof import('../src/services/musicTrack')>('../src/services/musicTrack');
  const provider = { isConnected: () => true, startMonitoring: jest.fn(), stopMonitoring: jest.fn() };
  musicProviders.set('fixture', provider);
  const admin = openClient();
  const player = openClient();
  const spectator = openClient();
  let roomCode: string;
  try {
    const created = await admin.timeout(3_000).emitWithAck('create_room', { token,
      musicProvider: 'fixture', roomType: 'Titre/Artiste', saveRoom: false,
    });
    roomCode = created.roomCode;
    expect(created.roomOptions).toMatchObject({ musicProvider: 'fixture', spotifyEnabled: false });
    await admin.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo: 'Admin', isAdmin: true, token });
    await player.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo: 'Aline' });
    expect(provider.startMonitoring).toHaveBeenCalledWith(roomCode);

    const joined = event(spectator, 'spectator_room_data');
    spectator.emit('join_as_spectator', { roomCode });
    await joined;
    const track = {
      id: 'fixture-1', title: 'Piste fictive', artist: 'Artiste fictif', artworkUrl: 'https://img/pochette',
      playlistInfo: { id: 'liste', name: 'Soirée', position: 2, total: 9, remaining: 7 },
    };
    const received = (name: string) => Promise.all([admin, player, spectator].map(socket => event<any>(socket, name)));
    const secrets = /fixture-1|fictive|fictif|pochette|liste/;
    const changed = received('music_track_changed');
    publishMusicTrack(server, roomCode, track);
    const [toAdmin, ...toOthers] = await changed;
    expect(toAdmin).toEqual({ roomCode, track, newTrack: track });
    for (const other of toOthers) {
      expect(JSON.stringify(other)).not.toMatch(secrets);
      expect(other.track.playlistInfo).toMatchObject({ name: 'Soirée', position: 2, total: 9 });
    }
    const late = openClient();
    expect(JSON.stringify(await late.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo: 'Tard' }))).not.toMatch(secrets);
    const watching = event(late, 'spectator_room_data');
    late.emit('join_as_spectator', { roomCode });
    expect(JSON.stringify(await watching)).not.toMatch(secrets);

    // Chaque réponse n'arrive qu'une fois trouvée ou dévoilée, et repart si l'admin la masque
    const step = async (name: string) => {
      const judged = received('judge_answer');
      admin.emit(name, { roomCode });
      return (await judged).slice(1).map(({ trackInfo: { artist, title, artworkUrl } }) => [artist, title, artworkUrl]);
    };
    const both = (...values: string[]) => [values, values];
    expect(await step('force_show_artist')).toEqual(both(track.artist, undefined, undefined));
    expect(await step('force_show_title')).toEqual(both(track.artist, track.title, track.artworkUrl));
    expect(await step('force_hide_artist')).toEqual(both(undefined, track.title, undefined));
    const buzz = await player.timeout(3_000).emitWithAck('buzz', { roomCode });
    expect(buzz.remainingMs).toBeGreaterThan(0);
  } finally {
    try {
      if (roomCode) await admin.timeout(3_000).emitWithAck('close_room', { roomCode });
    } finally {
      musicProviders.delete('fixture');
    }
  }
  expect(provider.stopMonitoring).toHaveBeenCalledWith(roomCode);
});

test.each([
  'year=2025&year=2026',
  'month=02&year=2025&year=2026',
  'month=02&month=03&year=2025',
])('rejects repeated ranking filters (%s) before reading Redis', async (query) => {
  const ranking = jest.requireActual<typeof import('../src/models/Ranking')>('../src/models/Ranking');
  const load = jest.spyOn(ranking, 'load').mockResolvedValue([]);
  try {
    const response = await fetch(`${url}/api/ranking?${query}`);
    expect(response.status).toBe(400);
    expect(load).not.toHaveBeenCalled();
  } finally {
    load.mockRestore();
  }
});

test('filters rankings by year and by month with single query values', async () => {
  const ranking = jest.requireActual<typeof import('../src/models/Ranking')>('../src/models/Ranking');
  const february = { pseudo: 'Aline', score: 13, isAdmin: false, timestamp: '03-02-25' };
  const march = { pseudo: 'Morgan', score: 9, isAdmin: false, timestamp: '15-03-25' };
  const lastYear = { pseudo: 'Camille', score: 7, isAdmin: false, timestamp: '08-02-24' };
  const load = jest.spyOn(ranking, 'load').mockResolvedValue([february, march, lastYear]);
  try {
    const year = await fetch(`${url}/api/ranking?year=2025&raw=1`);
    expect(year.status).toBe(200);
    expect(await year.json()).toEqual([february, march]);

    const month = await fetch(`${url}/api/ranking?year=2025&month=02`);
    expect(month.status).toBe(200);
    expect(await month.json()).toEqual([{ pseudo: 'Aline', score: 13 }]);
  } finally {
    load.mockRestore();
  }
});

test('keeps room codes, player ids and pseudos sent by clients away from Object.prototype', async () => {
  const admin = openClient();
  const attacker = openClient();
  const { roomCode } = await admin.timeout(3_000).emitWithAck('create_room', { token, saveRoom: false });
  await admin.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo: 'Admin', isAdmin: true, token });

  await expect(attacker.timeout(3_000).emitWithAck('join_room', { roomCode: '__proto__', pseudo: 'x', isAdmin: true, token }))
    .resolves.toEqual({ closed: true });
  admin.emit('adjust_score', { roomCode, playerId: '__proto__', adjustment: 5 });
  await admin.timeout(3_000).emitWithAck('time_sync', Date.now());

  const ranking = jest.requireActual<typeof import('../src/models/Ranking')>('../src/models/Ranking');
  const entry = { pseudo: '__proto__', score: 3, isAdmin: false, timestamp: '03-02-25' };
  await expect(ranking.getAggregated([entry, entry])).resolves.toEqual([{ pseudo: '__proto__', score: 6 }]);

  expect(Object.keys(Object.prototype)).toEqual([]);
  await admin.timeout(3_000).emitWithAck('close_room', { roomCode });
});

test('only the admin can undo the latest verdict and reopen its buzz', async () => {
  const admin = openClient();
  const player = openClient();
  const { roomCode } = await admin.timeout(3_000).emitWithAck('create_room', {
    token, roomType: 'Titre/Artiste', saveRoom: false, penaltyDelay: 10,
  });
  const room = roomModule.Room.get(roomCode);
  await admin.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo: 'Admin', token, isAdmin: true });
  await player.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo: 'Aline' });

  const verdict = async (judgment: string) => {
    const judged = event<{ undoJudgmentId: string }>(admin, 'judge_answer');
    admin.emit('judge_response', { roomCode, playerId: player.id, judgment });
    return (await judged).undoJudgmentId;
  };

  try {
    // Attribuer une pénalité de neuf points à un joueur qui n'en a que trois.
    room.players[player.id].score = 3;
    const buzzed = event(admin, 'player_buzzed');
    await player.timeout(3_000).emitWithAck('buzz', { roomCode, clientTimestamp: Date.now() });
    await buzzed;
    const judgmentId = await verdict('incorrect');
    expect(judgmentId).toBeTruthy();
    expect(room.players[player.id]).toMatchObject({ score: 0, penalty: { duration: 10_000 } });

    await expect(player.timeout(3_000).emitWithAck('undo_judgment', { roomCode, judgmentId }))
      .resolves.toMatchObject({ error: 'Non autorisé' });
    const restored = event(admin, 'buzzed');
    await expect(admin.timeout(3_000).emitWithAck('undo_judgment', { roomCode, judgmentId }))
      .resolves.toEqual({ success: true });
    expect(await restored).toMatchObject({ playerId: player.id, buzzedBy: 'Aline', restored: true });
    expect(room.firstBuzz).toBe(player.id);
    expect(room.players[player.id]).toMatchObject({ score: 3, buzzed: true });
    expect(room.players[player.id].penalty).toBeUndefined();

    const correctedId = await verdict('correct_artist');
    expect(room).toMatchObject({ artistFound: true, titleFound: false });
    await expect(admin.timeout(3_000).emitWithAck('undo_judgment', { roomCode, judgmentId }))
      .resolves.toMatchObject({ error: expect.any(String) });
    expect(room.players[player.id].score).toBe(13);
    const next = event(admin, 'next_question');
    admin.emit('next_question', { roomCode });
    await next;
    await expect(admin.timeout(3_000).emitWithAck('undo_judgment', { roomCode, judgmentId: correctedId }))
      .resolves.toMatchObject({ error: expect.any(String) });
  } finally {
    await admin.timeout(3_000).emitWithAck('close_room', { roomCode });
  }
});

test('survives events sent without payload or acknowledgement', async () => {
  const client = openClient();
  const events = ['join_room', 'buzz', 'join_as_spectator', 'close_room', 'kick_player',
    'adjust_score', 'judge_response', 'undo_judgment', 'pause_game'];
  for (const name of events) {
    client.emit(name);
    client.emit(name, null);
  }
  client.emit('join_room', { roomCode: 'NOPE', pseudo: 'Aline' });

  await expect(client.timeout(3_000).emitWithAck('join_room', { roomCode: 'NOPE', pseudo: 'Aline' }))
    .resolves.toEqual({ closed: true });
});


test('gives a role for the right password only', async () => {
  const post = (body: object) => fetch(`${url}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const accepted = await post({ password: testEnv.ADMIN_PASSWORD });
  expect((await accepted.json()).token).toMatch(/^admin_full\./);
  for (const body of [{ password: 'nope' }, { password: ['boss'] }, {}]) expect((await post(body)).status).toBe(401);
});

test('refuses forged, expired and outdated tokens', async () => {
  expect(verifyToken(token)).toBe('admin_full');
  const operator = await login(testEnv.OPERATOR_PASSWORD);
  const [, expires, signature] = operator.split('.');
  expect(verifyToken(`admin_full.${expires}.${signature}`)).toBeNull();
  expect(verifyToken(`admin_operator.${Number(expires) + 1}.${signature}`)).toBeNull();
  for (const bad of [undefined, '', testEnv.APP_SECRET, 'constructor.9999999999999.x', `${operator}.x`]) expect(verifyToken(bad)).toBeNull();

  const now = jest.spyOn(Date, 'now').mockReturnValue(Number(expires));
  expect(verifyToken(operator)).toBeNull();
  now.mockRestore();

  process.env.OPERATOR_PASSWORD = 'changed';
  expect(verifyToken(operator)).toBeNull();
  delete process.env.OPERATOR_PASSWORD;
  expect(await login('')).toBeNull();
  expect(verifyToken(operator)).toBeNull();
  process.env.OPERATOR_PASSWORD = testEnv.OPERATOR_PASSWORD;
});

test('keeps rooms and the ranking away from players and operators', async () => {
  const admin = openClient();
  const intruder = openClient();
  const { roomCode } = await admin.timeout(3_000).emitWithAck('create_room', { token });
  await admin.timeout(3_000).emitWithAck('join_room', { roomCode, pseudo: 'Admin', isAdmin: true, token });

  const send = (name: string, data: object) => intruder.timeout(3_000).emitWithAck(name, data);
  expect(await send('create_room', {})).toMatchObject({ unauthorized: true });
  expect(await send('join_room', { roomCode, pseudo: 'x', isAdmin: true, forceOwnership: true })).toMatchObject({ unauthorized: true });
  // Le pseudo de l'admin ne donne pas son entrée
  expect(await send('join_room', { roomCode, pseudo: 'Admin' })).toEqual({ error: 'Ce pseudo est déjà pris' });

  const operator = await login(testEnv.OPERATOR_PASSWORD);
  const created = await send('create_room', { saveRoom: true, token: operator });
  expect(created.roomOptions.saveRoom).toBe(false);

  const call = (path: string, bearer?: string) => fetch(`${url}/api${path}`, {
    method: path.endsWith('list') ? 'GET' : 'POST', headers: bearer ? { Authorization: `Bearer ${bearer}` } : {},
  }).then(response => response.status);
  expect(await call('/rooms/list')).toBe(401);
  expect(await call('/rooms/list', testEnv.APP_SECRET)).toBe(401);
  expect(await call('/rooms/list', operator)).toBe(200);
  for (const path of ['/ranking/purge', '/ranking/save', '/ranking/deletePseudo', '/ranking/modifyEntry', '/rooms/close',
    '/admin/purgeRanking', '/admin/saveGlobalRanking', '/admin/deletePseudo', '/admin/modifyEntry', '/admin/closeRoom']) {
    expect([path, await call(path), await call(path, operator)]).toEqual([path, 401, 403]);
  }

  const exists = (code: string) => fetch(`${url}/api/rooms/${code}/exists`).then(response => response.json());
  expect(await exists(roomCode)).toEqual({ exists: true });
  expect(await exists('__proto__')).toEqual({ exists: false });
  for (const code of [roomCode, created.roomCode]) roomModule.Room.delete(code);
});

// Sur un même Wi-Fi, les joueurs ont la même adresse que l'admin.
// En dernier : ce test épuise le quota des appels anonymes.
test('never locks the admin out because of anonymous calls', async () => {
  const request = (path: string, init?: RequestInit) => fetch(`${url}/api${path}`, init).then(response => response.status);
  const logIn = (password: string) => request('/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
  });
  await Promise.all(Array.from({ length: 30 }, () => logIn('nope')));
  expect(await logIn(testEnv.ADMIN_PASSWORD)).toBe(200);

  await Promise.all(Array.from({ length: 301 }, () => request('/spotify/status/NOPE')));
  expect(await request('/spotify/status/NOPE')).toBe(429);
  for (const path of ['/spotify/status/NOPE', '/rooms/list']) {
    expect(await request(path, { headers: { Authorization: `Bearer ${token}` } })).not.toBe(429);
  }
});
