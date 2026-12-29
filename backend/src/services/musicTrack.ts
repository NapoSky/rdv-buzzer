import type { Server } from 'socket.io';
import type { Track } from '../types/game';
import roomModule = require('../models/Room');

export function publishMusicTrack(server: Server, roomCode: string, track: Track | null, event = 'music_track_changed') {
  const { Room } = roomModule;
  if (!Room.resetMusicTrack(roomCode, track)) return;

  const room = Room.get(roomCode);
  server.to(roomCode).emit(event, { roomCode, track, newTrack: track });
  server.to(roomCode).emit('update_players', room.players);
}
