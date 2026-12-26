import spotifyConnectedIcon from '../../assets/icons/spotify-connected.svg';
import spotifyDisconnectedIcon from '../../assets/icons/spotify-disconnected.svg';
import { authenticateSpotify, disconnectSpotify, isSpotifyAuthenticated, pausePlayback, resumePlayback } from '../api/spotifyService';

export interface MusicStatus {
  connected: boolean;
  hasDevices?: boolean;
  user?: { name?: string; id?: string };
}

export interface MusicProvider {
  id: string;
  name: string;
  connectedIcon: string;
  disconnectedIcon: string;
  iconClass: string;
  connectionMessage: string;
  connect: (roomCode: string) => void;
  status: (roomCode: string) => Promise<MusicStatus>;
  disconnect: (roomCode: string) => Promise<{ success?: boolean }>;
  pause: (roomCode: string) => Promise<unknown>;
  play: (roomCode: string) => Promise<unknown>;
}

const spotify: MusicProvider = {
  id: 'spotify',
  name: 'Spotify',
  connectedIcon: spotifyConnectedIcon,
  disconnectedIcon: spotifyDisconnectedIcon,
  iconClass: 'bi bi-spotify',
  connectionMessage: 'SPOTIFY_CONNECTED',
  connect: authenticateSpotify,
  async status(roomCode) {
    const connected = await isSpotifyAuthenticated(roomCode);
    return { connected, hasDevices: connected };
  },
  disconnect: disconnectSpotify,
  pause: pausePlayback,
  play: resumePlayback,
};

export const musicProviders = new Map<string, MusicProvider>([[spotify.id, spotify]]);
export const defaultMusicProvider = spotify;
