import spotifyConnectedIcon from '../../assets/icons/spotify-connected.svg';
import spotifyDisconnectedIcon from '../../assets/icons/spotify-disconnected.svg';
import { authenticateSpotify, disconnectSpotify, isSpotifyAuthenticated, mutePlayback, pausePlayback, resumePlayback, seekPlayback, skipToNext, skipToPrevious, unmutePlayback } from '../api/spotifyService';
import { youtubePlayback } from './youtube';

export interface MusicStatus {
  connected: boolean;
  hasDevices?: boolean;
  user?: { name?: string; id?: string };
}

export interface MusicPlayback {
  id: string;
  name: string;
  connectedIcon: string;
  disconnectedIcon: string;
  connectionMessage: string;
  status: (roomCode: string) => Promise<MusicStatus>;
  pause: (roomCode: string) => Promise<unknown>;
  play: (roomCode: string) => Promise<unknown>;
  seek: (roomCode: string, positionMs: number) => Promise<unknown>;
  /** Répond `success: false` quand l'appareil ne permet pas de couper son volume. */
  mute: (roomCode: string) => Promise<unknown>;
  unmute: (roomCode: string) => Promise<unknown>;
  previous: (roomCode: string) => Promise<unknown>;
  next: (roomCode: string) => Promise<unknown>;
}

/** A provider with an account to connect, managed through MusicConnectionModal. */
export interface MusicProvider extends MusicPlayback {
  iconClass: string;
  connect: (roomCode: string) => void;
  disconnect: (roomCode: string) => Promise<{ success?: boolean }>;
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
  seek: seekPlayback,
  mute: mutePlayback,
  unmute: unmutePlayback,
  previous: skipToPrevious,
  next: skipToNext,
};

export const musicProviders = new Map<string, MusicPlayback | MusicProvider>([
  [spotify.id, spotify],
  [youtubePlayback.id, youtubePlayback],
]);
export const defaultMusicProvider = spotify;

export function isConnectableProvider(provider?: MusicPlayback): provider is MusicProvider {
  return !!provider && 'connect' in provider;
}
