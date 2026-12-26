import type { RoomOptions } from './game';

export function roomMusicProviderId(options?: Partial<RoomOptions> | null) {
  if (options?.musicProvider !== undefined) return options.musicProvider;
  return options?.spotifyEnabled ? 'spotify' : null;
}
