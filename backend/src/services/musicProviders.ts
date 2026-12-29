import type { Server, Socket } from 'socket.io';
import type { RoomOptions } from '../types/game';
import { roomMusicProviderId } from '../types/music';
import spotify = require('./spotifyService');
import spotifySockets = require('../socket/handlers/spotifyIntegrationHandler');
import { youtubeProvider, youtubeProviderId } from './youtubeService';

export interface MusicProvider {
  isConnected: (roomCode: string) => boolean;
  startMonitoring: (roomCode: string) => void;
  stopMonitoring: (roomCode: string) => void;
  attachSocketHandlers?: (socket: Socket, server: Server) => void;
}

export const musicProviders = new Map<string, MusicProvider>([
  ['spotify', {
    isConnected: spotify.isRoomConnected,
    startMonitoring: spotify.startSpotifyPolling,
    stopMonitoring: spotify.stopSpotifyPolling,
    attachSocketHandlers: spotifySockets.attachSpotifyIntegration,
  }],
  [youtubeProviderId, youtubeProvider],
]);

export function getRoomMusicProvider(options?: Partial<RoomOptions> | null) {
  return musicProviders.get(roomMusicProviderId(options) ?? '');
}
