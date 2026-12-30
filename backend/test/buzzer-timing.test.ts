import { join } from 'node:path';
import roomModule = require('../src/models/Room');
import buzzModule = require('../src/socket/handlers/buzzHandlers');
import playersModule = require('../src/socket/handlers/playerHandlers');
import timeSyncModule = require('../src/services/timeSyncService');
import loggerModule = require('../src/utils/logger');

const reference = process.env.RDV_JS_REFERENCE;
const versions = [
  { title: 'TypeScript', room: roomModule, buzz: buzzModule, players: playersModule, time: timeSyncModule, logger: loggerModule },
];

if (reference) {
  function load<T>(file: string): T {
    return jest.requireActual<T>(join(reference, 'src', file));
  }
  versions.push({
    title: 'JavaScript reference',
    room: load('models/Room.js'),
    buzz: load('socket/handlers/buzzHandlers.js'),
    players: load('socket/handlers/playerHandlers.js'),
    time: load('services/timeSyncService.js'),
    logger: load('utils/logger.js'),
  });
}

const epoch = 1_760_000_000_000;
const code = 'TIMING';
type Event = { target: string; name: string; payload: unknown };
type Handler = (...args: unknown[]) => void;
interface TestSocket {
  id: string;
  on(name: string, handler: Handler): void;
  send(name: string, ...args: unknown[]): void;
  ack(name: string, payload: unknown): unknown;
}

describe.each(versions)('$title buzzer timing', ({ room: { Room }, buzz, players, time, logger }) => {
  const events: Event[] = [];
  const sockets: TestSocket[] = [];
  const io = { to: (target: string) => {
    const channel = {
      emit: (name: string, payload: unknown) => events.push({ target, name, payload: structuredClone(payload) }),
      except: () => channel,
    };
    return channel;
  } };

  function socket(id: string): TestSocket {
    const listeners = new Map<string, Handler[]>();
    const instance = {
      id,
      on(name: string, handler: Handler) {
        const callbacks = listeners.get(name) ?? [];
        callbacks.push(handler);
        listeners.set(name, callbacks);
      },
      send(name: string, ...args: unknown[]) {
        const callbacks = listeners.get(name);
        if (!callbacks) throw new Error(`No handler for ${name}`);
        for (const callback of callbacks) callback(...args);
      },
      ack(name: string, payload: unknown) {
        const replies = jest.fn();
        this.send(name, payload, replies);
        expect(replies).toHaveBeenCalledTimes(1);
        return replies.mock.calls[0][0];
      },
    };
    buzz.attachEvents(instance, io);
    players.attachEvents(instance, io);
    sockets.push(instance);
    return instance;
  }

  function addPlayer(id: string, isAdmin = false) {
    const player = socket(id);
    Room.addPlayer(code, id, { pseudo: id, isAdmin, score: 0, buzzed: false, disconnected: false });
    return player;
  }

  const decisions = () => events.filter(event => event.name === 'buzzed').map(event => event.payload);
  const press = (player: ReturnType<typeof socket>, clientTimestamp = Date.now()) =>
    player.ack('buzz', { roomCode: code, clientTimestamp });
  // Le serveur mesure lui-même l'aller-retour ; `rtt` annoncé à 1 ms pour prouver qu'il n'est pas cru
  const registerSync = (player: ReturnType<typeof socket>, rtt: number, offset = 0) => {
    const now = Date.now();
    player.ack('time_sync', now);
    jest.setSystemTime(now + rtt);
    player.send('time_sync_offset', { offset, rtt: 1 });
    jest.setSystemTime(now);
  };

  beforeEach(() => {
    jest.useFakeTimers({ now: epoch });
    jest.spyOn(logger, 'info').mockImplementation(() => {});
    jest.spyOn(logger, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    Room.create(code, 'admin', { roomType: 'Standard', penaltyDelay: 0.3, saveRoom: false });
  });

  afterEach(() => {
    for (const client of sockets) client.send('disconnect');
    sockets.length = 0;
    events.length = 0;
    Room.delete(code);
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('echoes client clocks independently of the server stamp and keeps the last ten RTT samples', () => {
    const alice = addPlayer('Alice');
    expect(alice.ack('time_sync', epoch + 60_000)).toEqual({ serverTimestamp: epoch, clientTimestamp: epoch + 60_000 });
    expect(alice.ack('time_sync', epoch - 60_000)).toEqual({ serverTimestamp: epoch, clientTimestamp: epoch - 60_000 });
    expect(alice.ack('time_sync', null)).toEqual({ serverTimestamp: epoch, clientTimestamp: epoch });
    for (let i = 1; i <= 12; i++) registerSync(alice, i * 10, i);
    expect(time.getStats(alice.id)).toMatchObject({
      offsets: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12], averageRtt: 75, medianOffset: 8,
    });
    expect(time.getStats(alice.id).jitter).toBeCloseTo(Math.sqrt(825));
    alice.send('disconnect');
    expect(time.getStats(alice.id)).toBeNull();
  });

  test('acknowledges immediately and ranks synchronized clicks by timestamp rather than arrival order', () => {
    const admin = addPlayer('admin', true);
    const alice = addPlayer('Alice');
    const bob = addPlayer('Bob');
    registerSync(admin, 30);
    registerSync(alice, 30);
    registerSync(bob, 90);
    expect(press(alice, epoch)).toEqual({ received: true });
    jest.advanceTimersByTime(35);
    expect(press(bob, epoch - 2)).toEqual({ received: true });
    expect(press(alice, epoch - 20)).toEqual({ received: true, duplicate: true });
    jest.advanceTimersByTime(144);
    expect(decisions()).toHaveLength(0);
    jest.advanceTimersByTime(1);
    expect(decisions()).toEqual([expect.objectContaining({
      buzzedBy: 'Bob',
      _debug: expect.objectContaining({ compensatedTime: epoch - 2, candidateCount: 2, syncedCount: 2, wasRandomTieBreak: null }),
    })]);
    expect(press(alice)).toMatchObject({ lateAttempt: true, buzzedBy: 'Bob' });
  });

  test.each([1, -Infinity, NaN, '0'])('never lets a forged click time (%s) beat an earlier buzz', (forged) => {
    const alice = addPlayer('Alice');
    const mallory = addPlayer('Mallory');
    registerSync(alice, 30);
    registerSync(mallory, 30);
    press(alice);
    jest.advanceTimersByTime(100);
    press(mallory, forged as number);
    jest.advanceTimersByTime(500);
    expect(decisions()).toEqual([expect.objectContaining({ buzzedBy: 'Alice' })]);
  });

  test('caps the head start of a player who slows down their own connection', () => {
    const mallory = addPlayer('Mallory');
    registerSync(mallory, 5_000);
    press(mallory, 1);
    jest.advanceTimersByTime(600);
    expect(decisions()).toEqual([expect.objectContaining({ _debug: expect.objectContaining({ compensatedTime: epoch - 300 }) })]);
  });

  // Sans heure exploitable le bornage ne s'applique pas : l'avance estimée doit rester plafonnée
  test.each([null, NaN])('caps the head start of a phone that passes as unsynchronized (%s)', (stamp) => {
    const mallory = addPlayer('Mallory');
    registerSync(mallory, 5_000);
    press(mallory, stamp as number);
    jest.advanceTimersByTime(600);
    expect(decisions()).toEqual([expect.objectContaining({ _debug: expect.objectContaining({ compensatedTime: epoch - 75 }) })]);
  });

  test('ignores a clock offset sent without a sync', () => {
    const mallory = addPlayer('Mallory');
    mallory.send('time_sync_offset', { offset: 0, rtt: 1 });
    expect(time.getStats(mallory.id)).toBeNull();
  });

  test('gives a round opened after a reset its whole arbitration window', () => {
    const admin = addPlayer('admin', true);
    const alice = addPlayer('Alice');
    press(alice);
    jest.advanceTimersByTime(120);
    admin.send('reset_buzzer', { roomCode: code });
    press(alice);
    jest.advanceTimersByTime(149);
    expect(decisions()).toHaveLength(0);
    jest.advanceTimersByTime(1);
    expect(decisions()).toHaveLength(1);
  });

  test('filters unusable RTT measurements out of the arbitration window', () => {
    const admin = addPlayer('admin', true);
    const alice = addPlayer('Alice');
    const bob = addPlayer('Bob');
    registerSync(admin, 10);
    registerSync(alice, 100);
    registerSync(bob, 2000);
    expect(press(alice)).toEqual({ received: true });
    jest.advanceTimersByTime(194);
    expect(decisions()).toHaveLength(0);
    jest.advanceTimersByTime(1);
    expect(decisions()).toEqual([expect.objectContaining({ buzzedBy: 'Alice' })]);
  });

  test('uses reception time minus half the fallback RTT before the client synchronizes', () => {
    addPlayer('admin', true);
    const alice = addPlayer('Alice');
    expect(press(alice, epoch + 60_000)).toEqual({ received: true });
    jest.advanceTimersByTime(150);
    expect(decisions()).toEqual([expect.objectContaining({
      buzzedBy: 'Alice',
      _debug: expect.objectContaining({ compensatedTime: epoch - 75, latency: 150, syncedCount: 0 }),
    })]);
  });

  test('draws between close unsynchronized clicks and emits a single decision', () => {
    const random = jest.spyOn(Math, 'random').mockReturnValue(0.9);
    const alice = addPlayer('Alice');
    const bob = addPlayer('Bob');
    press(alice);
    jest.advanceTimersByTime(4);
    press(bob);
    jest.advanceTimersByTime(146);
    expect(random).toHaveBeenCalledTimes(1);
    expect(decisions()).toEqual([expect.objectContaining({
      buzzedBy: 'Bob',
      _debug: expect.objectContaining({ wasRandomTieBreak: true, equalityThreshold: 75, syncedCount: 0 }),
    })]);
  });

  test('removes a disconnected candidate and makes a reconnecting socket start unsynchronized', () => {
    const alice = addPlayer('Alice');
    const bob = addPlayer('Bob');
    registerSync(alice, 50);
    registerSync(bob, 50);
    press(alice, epoch - 1);
    press(bob);
    alice.send('disconnect');
    Room.removePlayer(code, alice.id);
    addPlayer('Alice-reconnected');
    expect(time.getStats('Alice-reconnected')).toBeNull();
    jest.advanceTimersByTime(150);
    expect(decisions()).toEqual([expect.objectContaining({
      buzzedBy: 'Bob', _debug: expect.objectContaining({ candidateCount: 1 }),
    })]);
  });

  test('rejects new buzzes while paused, while judging, or during a track transition', () => {
    const alice = addPlayer('Alice');
    Room.setPaused(code, true);
    expect(press(alice)).toMatchObject({ error: expect.stringMatching(/pause/) });
    Room.setPaused(code, false);
    Room.setJudgmentInProgress(code, true);
    expect(press(alice)).toMatchObject({ error: expect.stringMatching(/Jugement/) });
    Room.setJudgmentInProgress(code, false);
    const room = Room.get(code);
    room.options.spotifyEnabled = true;
    room.trackChangedAt = Date.now();
    expect(press(alice)).toMatchObject({ remainingMs: 3000 });
    jest.advanceTimersByTime(2999);
    expect(press(alice)).toMatchObject({ remainingMs: 1 });
    jest.advanceTimersByTime(1);
    expect(press(alice)).toEqual({ received: true });
  });

  test('keeps another player eligible after an incorrect judgment and freezes the penalty while they hold the hand', () => {
    const admin = addPlayer('admin', true);
    const alice = addPlayer('Alice');
    const bob = addPlayer('Bob');
    press(alice);
    jest.advanceTimersByTime(150);
    expect(Room.get(code).firstBuzz).toBe(alice.id);
    admin.send('judge_response', { roomCode: code, playerId: alice.id, judgment: 'incorrect' });
    expect(Room.isJudgmentInProgress(code)).toBe(false);
    expect(events).toContainEqual({ target: alice.id, name: 'buzzer_disabled', payload: { duration: 300, isPenalty: true } });
    expect(press(bob)).toEqual({ received: true });
    jest.advanceTimersByTime(150);
    expect(Room.get(code).firstBuzz).toBe(bob.id);
    jest.advanceTimersByTime(1000);
    const frozen = Room.get(code).players[alice.id].penalty.remainingMs;
    expect(frozen).toBeGreaterThan(0);
    jest.advanceTimersByTime(1000);
    expect(Room.get(code).players[alice.id].penalty.remainingMs).toBe(frozen);
    expect(events).toContainEqual({ target: alice.id, name: 'penalty_state', payload: expect.objectContaining({ frozen: true }) });
    expect(Room.get(code).firstBuzz).toBe(bob.id);
    expect(Room.get(code).players[bob.id].buzzed).toBe(true);

    admin.send('judge_response', { roomCode: code, playerId: bob.id, judgment: 'incorrect' });
    jest.advanceTimersByTime(frozen + 100);
    expect(Room.get(code).players[alice.id]).not.toHaveProperty('penalty');
    expect(Room.get(code).players[alice.id].buzzed).toBe(false);
  });

  test('drops penalties on the next question or track', () => {
    const admin = addPlayer('admin', true);
    const alice = addPlayer('Alice');
    for (const next of [
      () => admin.send('next_question', { roomCode: code }),
      () => Room.resetMusicTrack(code, null),
    ]) {
      press(alice);
      jest.advanceTimersByTime(150);
      admin.send('judge_response', { roomCode: code, playerId: alice.id, judgment: 'incorrect' });
      next();
      expect(Room.get(code).players[alice.id]).not.toHaveProperty('penalty');
      expect(press(alice)).toEqual({ received: true });
      admin.send('reset_buzzer', { roomCode: code });
    }
  });

  test('keeps a penalty through later judgments, a pass and a reconnection until it expires', () => {
    const admin = addPlayer('admin', true);
    const alice = addPlayer('Alice');
    const bob = addPlayer('Bob');
    const judgeWrong = (player: ReturnType<typeof socket>) => {
      press(player);
      jest.advanceTimersByTime(150);
      admin.send('judge_response', { roomCode: code, playerId: player.id, judgment: 'incorrect' });
    };
    judgeWrong(alice);
    judgeWrong(bob);
    const penalised = { error: expect.stringMatching(/Pénalité/) };
    expect(press(alice)).toMatchObject(penalised);
    admin.send('reset_buzzer', { roomCode: code });
    expect(press(alice)).toMatchObject(penalised);

    const reconnected = socket('Alice-again');
    Room.addPlayer(code, reconnected.id, { ...Room.get(code).players[alice.id] });
    Room.removePlayer(code, alice.id);
    expect(press(reconnected)).toMatchObject(penalised);
    jest.advanceTimersByTime(300);
    expect(Room.get(code).players[reconnected.id]).not.toHaveProperty('penalty');
    expect(events).toContainEqual({ target: reconnected.id, name: 'buzzer_enabled', payload: undefined });
    expect(press(reconnected)).toEqual({ received: true });
  });

  test('lifts penalties when the admin uses the reset buzzer button', () => {
    const admin = addPlayer('admin', true);
    const alice = addPlayer('Alice');
    press(alice);
    jest.advanceTimersByTime(150);
    admin.send('judge_response', { roomCode: code, playerId: alice.id, judgment: 'incorrect' });
    admin.send('reset_buzzer', { roomCode: code, liftPenalties: true });
    expect(press(alice)).toEqual({ received: true });
  });

  test('clears a pending round when the admin resets the buzzer without an immediate restart', () => {
    const admin = addPlayer('admin', true);
    const alice = addPlayer('Alice');
    press(alice);
    jest.advanceTimersByTime(25);
    admin.send('reset_buzzer', { roomCode: code });
    jest.advanceTimersByTime(200);
    expect(decisions()).toHaveLength(0);
    expect(Room.get(code).firstBuzz).toBeNull();
  });
});
