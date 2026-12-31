import type { Server } from 'socket.io';
import type { Playback, RoomState, Track } from '../types/game';
import roomModule = require('../models/Room');

export function currentPlayback({ playback, currentTrack }: RoomState) {
  if (!playback || playback.trackId !== currentTrack?.id) return null;
  const { positionMs, durationMs, playing, at } = playback;
  return { positionMs: positionMs + (playing ? Date.now() - at : 0), durationMs, playing };
}

export function updateMusicPlayback(server: Server, room: RoomState, playback: Playback) {
  const previous = room.playback;
  room.playback = playback;
  if (previous?.trackId === playback.trackId && previous.playing === playback.playing) return;
  if (room.options.lyricsEnabled === false) return;
  const lyricsVisible = room.trackIsFullyFound || room.currentTrack?.given || (room.options.lyricsGame && room.paused);
  if (!lyricsVisible) return;
  const position = currentPlayback(room);
  if (!position) return;

  const trackId = roomModule.Room.getPublicTrack(room.code)?.id;
  server.to(room.code).emit('music_playback', { trackId, ...position });
}

/** Envoie la piste complète à l'admin, et aux autres seulement ce qui a été trouvé. */
export function emitWithTrack(server: Server, roomCode: string, event: string, payload: (track: Track | null, forAdmin: boolean) => object) {
  const { adminId, currentTrack } = roomModule.Room.get(roomCode);
  if (adminId) server.to(adminId).emit(event, payload(currentTrack, true));
  server.to(roomCode).except(adminId ?? []).emit(event, payload(roomModule.Room.getPublicTrack(roomCode), false));
}

export function publishMusicTrack(server: Server, roomCode: string, track: Track | null, event = 'music_track_changed') {
  const { Room } = roomModule;
  if (!Room.resetMusicTrack(roomCode, track)) return;

  const { adminId, options, players } = Room.get(roomCode);
  // « Qui a mis ça ? » lance ses morceaux et les annonce lui-même
  if (options.whoGame) {
    if (adminId) server.to(adminId).emit(event, { roomCode, track, newTrack: track });
    return;
  }
  // Un mode de jeu : les écrans n'apprennent le morceau qu'avec `announceTrack`, une fois sa visibilité connue
  if ((options.lyricsGame || options.yearGame) && track) {
    if (adminId) server.to(adminId).emit(event, { roomCode, track, newTrack: track });
  } else {
    emitWithTrack(server, roomCode, event, visible => ({ roomCode, track: visible, newTrack: visible }));
  }
  server.to(roomCode).emit('update_players', players);
}

export function announceTrack(server: Server, roomCode: string) {
  const track = roomModule.Room.getPublicTrack(roomCode);
  server.to(roomCode).except(roomModule.Room.get(roomCode).adminId ?? []).emit('music_track_changed', { roomCode, track, newTrack: track });
}
