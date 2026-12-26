import type { Socket } from 'socket.io-client';
import type { RoomOptions, Track } from '../../types/game';

interface TrackChange {
  roomCode?: string;
  track?: Track | null;
  newTrack?: Track | null;
}

export function roomMusicProviderId(options?: Partial<RoomOptions> | null) {
  if (options?.musicProvider !== undefined) return options.musicProvider;
  return options?.spotifyEnabled ? 'spotify' : null;
}

export function subscribeToTrackChanges(socket: Socket, handler: (data: TrackChange) => void) {
  socket.on('music_track_changed', handler);
  socket.on('spotify_track_changed', handler);
  return () => {
    socket.off('music_track_changed', handler);
    socket.off('spotify_track_changed', handler);
  };
}
