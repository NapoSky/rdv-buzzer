import { afterEach, describe, expect, test } from '@jest/globals';
import rooms = require('../src/models/Room');

const { Room, defaultRoomOptions } = rooms;
const code = 'TEST';
const player = { pseudo: 'Aline', score: 12, isAdmin: false, disconnected: false, buzzed: false };

afterEach(() => Room.delete(code));

describe('Room', () => {
  test('uses the original defaults and preserves explicit options', () => {
    const room = Room.create(code, 'admin', { roomType: 'Standard', spotifyEnabled: false, pointsCorrect: 15 });
    expect(room.options).toEqual({ ...defaultRoomOptions, roomType: 'Standard', pointsCorrect: 15 });
    expect(Room.getClientState(code)).toMatchObject({
      paused: false, options: room.options, firstBuzzPlayer: null, currentTrack: null,
    });
  });

  test('publishes the name of the first player to buzz and clears it on reset', () => {
    Room.create(code, 'admin');
    Room.addPlayer(code, 'player', player);
    Room.setFirstBuzz(code, 'player');
    expect(Room.getClientState(code).firstBuzzPlayer).toBe('Aline');
    Room.resetBuzz(code);
    expect(Room.getClientState(code).firstBuzzPlayer).toBeNull();
  });

  test('preserves scores in the Redis format and restores a room awaiting reconnection', () => {
    Room.create(code, 'admin', { saveRoom: false });
    Room.addPlayer(code, 'player', player);
    const saved = Room.toRedis(code);
    expect(saved).toMatchObject({ code, players: [{ pseudo: 'Aline', score: 12, isAdmin: false }] });
    Room.delete(code);
    expect(Room.fromRedis(code, saved)).toMatchObject({
      adminId: null, paused: true, players: {}, _persistedPlayers: saved.players,
    });
  });

  test.each([
    ['Standard', true],
    ['Titre/Artiste', false],
  ] as const)('handles partial guesses for room type %s', (roomType, fullyFound) => {
    Room.create(code, 'admin', { roomType });
    Room.updateTrackFoundStatus(code, true, false);
    expect(Room.get(code).trackIsFullyFound).toBe(fullyFound);
    Room.updateTrackFoundStatus(code, true, true);
    expect(Room.get(code).trackIsFullyFound).toBe(true);
  });
});
