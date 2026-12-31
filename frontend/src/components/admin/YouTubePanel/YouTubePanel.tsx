import React, { useEffect, useEffectEvent, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Cross2Icon } from '@radix-ui/react-icons';
import Button from '../../ui/Button';
import { Input } from '../../ui/Field';
import { cn } from '../../ui/cn';
import { getSocket } from '../../../services/socket/socketService';
import { loadYouTubeApi, parsePlaylistId, setActiveYouTubePlayer, type YouTubePlayer } from '../../../services/music/youtube';
import type { Track } from '../../../types/game';

const PLAYING = 1;
const BUFFERING = 3;
const MAX_SKIPPED_IN_A_ROW = 5;

interface Saved {
  playlistId: string;
  index: number;
}

const storageKey = (roomCode: string) => `youtubePlaylist:${roomCode}`;

function readSaved(roomCode: string): Saved | null {
  try {
    return JSON.parse(localStorage.getItem(storageKey(roomCode)) ?? 'null');
  } catch {
    return null;
  }
}

function ask(event: string, data: object) {
  return new Promise<{ success?: boolean; error?: string }>(resolve => {
    getSocket().timeout(8000).emit(event, data, (timeout: Error | null, response) => {
      resolve(timeout ? { error: 'Le serveur ne répond pas' } : response);
    });
  });
}

const action = 'tw:min-h-11';
const actionRow = 'tw:flex tw:gap-2 tw:[&>button]:flex-1';

interface Props {
  roomCode: string;
  track: Track | null;
  open: boolean;
  /** Whether the room currently plays from YouTube. */
  active: boolean;
  buzzed: boolean;
  foundTitle: boolean;
  foundArtist: boolean;
  onForceShowTitle: () => void;
  onForceShowArtist: () => void;
  onForceHideTitle: () => void;
  onForceHideArtist: () => void;
  onOpen: () => void;
  onClose: () => void;
  onPlayingChange: (playing: boolean) => void;
  onNext: () => void;
  /** Une autre vidéo démarre, avant que le serveur ne le sache. */
  onNewVideo: () => void;
}

const YouTubePanel = ({
  roomCode, track, open, active, buzzed, foundTitle, foundArtist,
  onForceShowTitle, onForceShowArtist, onForceHideTitle, onForceHideArtist, onOpen, onClose, onPlayingChange, onNext, onNewVideo,
}: Props) => {
  const newVideo = useEffectEvent(onNewVideo);
  const [input, setInput] = useState('');
  const [playlistId, setPlaylistId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const container = useRef<HTMLDivElement>(null);
  const player = useRef<YouTubePlayer | null>(null);

  const load = async (id: string) => {
    setMessage('');
    const result = await ask('youtube_start', { roomCode });
    if (result.error) return setMessage(result.error);
    if (readSaved(roomCode)?.playlistId !== id) {
      localStorage.setItem(storageKey(roomCode), JSON.stringify({ playlistId: id, index: 0 }));
    }
    setPlaylistId(id);
  };

  useEffect(() => {
    // The judgment modal must not be covered.
    if (buzzed) onClose();
  }, [buzzed]);

  useEffect(() => {
    const saved = readSaved(roomCode);
    if (saved) void load(saved.playlistId);
  }, [roomCode]);

  useEffect(() => {
    if (!playlistId) return;
    let disposed = false;
    let instance: YouTubePlayer | null = null;
    let skipped = 0;
    let lastVideo: string | undefined;
    const host = document.createElement('div');
    container.current!.appendChild(host);

    const report = async () => {
      const videos = instance!.getPlaylist();
      const index = instance!.getPlaylistIndex();
      if (!videos?.[index]) return;
      localStorage.setItem(storageKey(roomCode), JSON.stringify({ playlistId, index }));
      const result = await ask('youtube_track', {
        roomCode, playlistId, videoId: videos[index], position: index + 1, total: videos.length,
      });
      if (!disposed) setMessage(result.error ?? '');
    };

    // La vue spectateur cale les paroles sur cette position
    const reportPosition = (stateChanged = false) => {
      const videoId = player.current?.getPlaylist()?.[player.current.getPlaylistIndex()];
      if (!videoId) return;
      const socket = getSocket();
      (stateChanged ? socket : socket.volatile).emit('youtube_playback', {
        roomCode,
        videoId,
        positionMs: Math.round(player.current!.getCurrentTime() * 1000),
        durationMs: Math.round(player.current!.getDuration() * 1000),
        playing: player.current!.getPlayerState() === PLAYING,
      });
    };
    const positionTimer = setInterval(reportPosition, 2000);

    loadYouTubeApi().then(YT => {
      if (disposed) return;
      instance = new YT.Player(host, {
        width: '100%',
        height: '100%',
        playerVars: { listType: 'playlist', list: playlistId, playsinline: 1, rel: 0 },
        events: {
          onReady: () => {
            const index = readSaved(roomCode)?.index ?? 0;
            if (index > 0) instance!.cuePlaylist({ listType: 'playlist', list: playlistId, index });
            player.current = instance;
            setActiveYouTubePlayer(instance);
          },
          onStateChange: ({ data }: { data: number }) => {
            const video = instance!.getPlaylist()?.[instance!.getPlaylistIndex()];
            if (video && lastVideo && video !== lastVideo) newVideo();
            lastVideo = video ?? lastVideo;
            onPlayingChange(data === PLAYING || data === BUFFERING);
            reportPosition(true);
            if (data !== PLAYING) return;
            skipped = 0;
            void report();
          },
          onError: () => {
            setMessage('Vidéo non lisible dans le lecteur intégré.');
            if (++skipped <= MAX_SKIPPED_IN_A_ROW) instance!.nextVideo();
          },
          onAutoplayBlocked: () => {
            setMessage('Touchez la vidéo pour lancer la lecture.');
            onOpen();
          },
        },
      });
    }).catch(error => {
      if (!disposed) setMessage(error.message);
    });

    return () => {
      disposed = true;
      clearInterval(positionTimer);
      player.current = null;
      setActiveYouTubePlayer(null);
      onPlayingChange(false);
      instance?.destroy();
      container.current?.replaceChildren();
    };
  }, [playlistId, roomCode]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const id = parsePlaylistId(input);
    if (!id) return setMessage('Collez l\'adresse d\'une playlist YouTube (les « Mix » ne sont pas pris en charge).');
    setInput('');
    void load(id);
  };

  const stop = async () => {
    const result = await ask('youtube_stop', { roomCode });
    if (result.error) return setMessage(result.error);
    localStorage.removeItem(storageKey(roomCode));
    setPlaylistId(null);
    onClose();
  };

  return createPortal(
    // Closing only hides the modal: the player stays mounted so the music keeps playing.
    // Rendered in <body>: the admin container clips and repositions fixed descendants.
    <div
      className={cn('tw:fixed tw:inset-0 tw:z-[1050] tw:overflow-y-auto tw:bg-black/50', !open && 'tw:invisible tw:pointer-events-none tw:**:transition-none!')}
      role="dialog"
      aria-label="Lecteur YouTube"
      aria-hidden={!open}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    >
      {/* pointer-events : un appui au-dessus ou au-dessous de la fenêtre atteint le fond */}
      <div className="tw:pointer-events-none tw:mx-auto tw:my-2 tw:flex tw:min-h-[calc(100%-1rem)] tw:w-[calc(100%-1rem)] tw:max-w-[500px] tw:items-center">
        <div className={cn('tw:flex tw:w-full tw:min-w-0 tw:flex-col tw:rounded-card tw:bg-white tw:p-2 tw:text-ink tw:shadow-2xl tw:dark:bg-surface-dark tw:dark:text-ink-dark', open && 'tw:pointer-events-auto')}>
          <div className="tw:flex tw:items-center tw:justify-between tw:gap-3 tw:border-0 tw:border-b tw:border-solid tw:border-line tw:px-3 tw:py-2 tw:dark:border-line-dark">
            <h5 className="tw:m-0 tw:text-lg tw:font-semibold">YouTube</h5>
            <button type="button" className="tw:inline-flex tw:size-9 tw:shrink-0 tw:cursor-pointer tw:items-center tw:justify-center tw:rounded-full tw:border-0 tw:bg-transparent tw:p-0 tw:text-inherit tw:hover:bg-black/5 tw:dark:hover:bg-white/10" aria-label="Fermer" onClick={onClose}>
              <Cross2Icon />
            </button>
          </div>

          <div className="tw:flex tw:flex-col tw:gap-2 tw:px-4 tw:py-2">
            {/* Le lecteur rétrécit sur les écrans bas, jusqu'à la taille minimale permise par YouTube */}
            <div ref={container} className={cn('tw:aspect-video tw:max-h-[max(200px,calc(100dvh-520px))] tw:w-full tw:[&_iframe]:block', !playlistId && 'tw:hidden')} />

            {message && <div className="tw:rounded-lg tw:border tw:border-solid tw:border-warning/60 tw:bg-warning/20 tw:px-3 tw:py-2 tw:text-[0.85rem]" role="status">{message}</div>}

            <form onSubmit={submit} className="tw:flex tw:gap-2">
              <div className="tw:min-w-0 tw:flex-1">
                <Input
                  value={input}
                  onChange={event => setInput(event.target.value)}
                  placeholder="Adresse de la playlist"
                  aria-label="Adresse de la playlist YouTube"
                />
              </div>
              <Button type="submit" variant="success" className={action} disabled={!input.trim()}>Charger</Button>
            </form>

            {playlistId && (
              <>
                {track?.playlistInfo && (
                  <div className="tw:flex tw:flex-col">
                    <strong>{track.artist} — {track.title}</strong>
                    <small>{track.playlistInfo.name} · piste {track.playlistInfo.position} sur {track.playlistInfo.total}</small>
                    {track.playlistInfo.total === 200 && <small className="tw:text-ink-soft tw:dark:text-ink-soft-dark">Le lecteur intégré se limite aux 200 premiers titres.</small>}
                  </div>
                )}
                <div className={actionRow}>
                  <Button variant="ghost" className={cn(action, 'tw:text-brand!')} onClick={() => player.current?.previousVideo()}>⏮ Précédente</Button>
                  <Button className={action} onClick={onNext}>Suivante ⏭</Button>
                </div>
                <div className={actionRow}>
                  <Button variant="ghost" className={cn(action, 'tw:text-warning-strong!')} onClick={foundTitle ? onForceHideTitle : onForceShowTitle}>
                    {foundTitle ? 'Masquer titre' : 'Afficher titre'}
                  </Button>
                  <Button variant="ghost" className={cn(action, 'tw:text-warning-strong!')} onClick={foundArtist ? onForceHideArtist : onForceShowArtist}>
                    {foundArtist ? 'Masquer artiste' : 'Afficher artiste'}
                  </Button>
                </div>
              </>
            )}
          </div>

          <div className="tw:flex tw:flex-wrap tw:justify-between tw:gap-2 tw:border-0 tw:border-t tw:border-solid tw:border-line tw:px-4 tw:pt-2 tw:pb-1 tw:dark:border-line-dark">
            {(active || playlistId) && (
              <Button variant="ghost" className={cn(action, 'tw:text-danger!')} onClick={stop}>Arrêter YouTube</Button>
            )}
            <Button variant="secondary" className={cn(action, 'tw:ml-auto')} onClick={onClose}>Fermer</Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default YouTubePanel;
