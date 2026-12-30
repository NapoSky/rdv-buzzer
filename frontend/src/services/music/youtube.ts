import youtubeConnectedIcon from '../../assets/icons/youtube-connected.svg';
import youtubeDisconnectedIcon from '../../assets/icons/youtube-disconnected.svg';

export const youtubeProviderId = 'youtube';
const youtubeStatusMessage = 'YOUTUBE_STATUS';

export interface YouTubePlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  nextVideo: () => void;
  previousVideo: () => void;
  getPlaylist: () => string[] | null;
  getPlaylistIndex: () => number;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  cuePlaylist: (options: { listType: 'playlist'; list: string; index: number }) => void;
  destroy: () => void;
}

interface YouTubeApi {
  Player: new (element: HTMLElement, options: object) => YouTubePlayer;
}

declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let activePlayer: YouTubePlayer | null = null;
// Un son coupé par l'admin dans le lecteur doit le rester
let mutedByGame = false;

// Only a ready player may be registered: its methods do not exist before that.
export function setActiveYouTubePlayer(player: YouTubePlayer | null) {
  activePlayer = player;
  window.postMessage({ type: youtubeStatusMessage }, window.location.origin);
}

export const youtubePlayback = {
  id: youtubeProviderId,
  name: 'YouTube',
  connectedIcon: youtubeConnectedIcon,
  disconnectedIcon: youtubeDisconnectedIcon,
  connectionMessage: youtubeStatusMessage,
  status: async () => ({ connected: !!activePlayer }),
  pause: async () => activePlayer?.pauseVideo(),
  play: async () => activePlayer?.playVideo(),
  seek: async (_roomCode: string, positionMs: number) => activePlayer?.seekTo(positionMs / 1000, true),
  mute: async () => {
    if (!activePlayer || activePlayer.isMuted()) return;
    activePlayer.mute();
    mutedByGame = true;
  },
  unmute: async () => {
    if (mutedByGame) activePlayer?.unMute();
    mutedByGame = false;
  },
  previous: async () => activePlayer?.previousVideo(),
  next: async () => activePlayer?.nextVideo(),
};

export function parsePlaylistId(input: string) {
  const value = input.trim();
  let id = value;
  if (value.includes('/')) {
    try {
      const url = new URL(value.includes('://') ? value : `https://${value}`);
      if (!/(^|\.)(youtube\.com|youtu\.be)$/.test(url.hostname)) return null;
      id = url.searchParams.get('list') ?? '';
    } catch {
      return null;
    }
  }
  // "RD" lists are personal mixes generated on the fly, without a stable track count.
  return /^[\w-]{10,64}$/.test(id) && !id.startsWith('RD') ? id : null;
}

let apiPromise: Promise<YouTubeApi> | null = null;

export function loadYouTubeApi() {
  apiPromise ??= new Promise<YouTubeApi>((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = () => {
      apiPromise = null;
      script.remove();
      reject(new Error('YouTube injoignable'));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}
