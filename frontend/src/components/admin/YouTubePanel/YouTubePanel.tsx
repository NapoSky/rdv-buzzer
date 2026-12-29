import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './YouTubePanel.css';
import { getSocket } from '../../../services/socket/socketService';
import { loadYouTubeApi, parsePlaylistId, setActiveYouTubePlayer, type YouTubePlayer } from '../../../services/music/youtube';
import type { Track } from '../../../types/game';

const PLAYING = 1;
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

interface Props {
  roomCode: string;
  track: Track | null;
  buzzed: boolean;
  foundTitle: boolean;
  foundArtist: boolean;
  onForceShowTitle: () => void;
  onForceShowArtist: () => void;
  onForceHideTitle: () => void;
  onForceHideArtist: () => void;
  onClose: () => void;
}

const YouTubePanel = ({
  roomCode, track, buzzed, foundTitle, foundArtist,
  onForceShowTitle, onForceShowArtist, onForceHideTitle, onForceHideArtist, onClose,
}: Props) => {
  const [expanded, setExpanded] = useState(true);
  const [input, setInput] = useState('');
  const [playlistId, setPlaylistId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const container = useRef<HTMLDivElement>(null);
  const player = useRef<YouTubePlayer | null>(null);
  // Without a player there is nothing to shrink to.
  const collapsed = !expanded && !!playlistId;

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
    // In portrait the expanded panel would cover the judgment buttons.
    if (buzzed && window.matchMedia('(max-width: 899px)').matches) setExpanded(false);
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
            if (data !== PLAYING) return;
            skipped = 0;
            void report();
          },
          onError: () => {
            setMessage('Vidéo non lisible dans le lecteur intégré.');
            if (++skipped <= MAX_SKIPPED_IN_A_ROW) instance!.nextVideo();
          },
          onAutoplayBlocked: () => setMessage('Touchez la vidéo pour lancer la lecture.'),
        },
      });
    }).catch(error => {
      if (!disposed) setMessage(error.message);
    });

    return () => {
      disposed = true;
      player.current = null;
      setActiveYouTubePlayer(null);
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
    // The player stays mounted and visible when retracted: YouTube forbids playback from a hidden player.
    // Rendered in <body>: the admin container clips and repositions fixed descendants.
    <aside className={`youtube-panel ${collapsed ? 'collapsed' : ''}`} aria-label="Lecteur YouTube">
      <div className="youtube-panel-header">
        <span>YouTube</span>
        {playlistId ? (
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setExpanded(!expanded)} aria-expanded={!collapsed}>
            {collapsed ? 'Agrandir' : 'Réduire'}
          </button>
        ) : (
          <button type="button" className="btn-close" aria-label="Fermer" onClick={stop}></button>
        )}
      </div>

      <div ref={container} className={`youtube-player ${playlistId ? '' : 'empty'}`} />

      {message && <div className="alert alert-warning youtube-message" role="status">{message}</div>}

      {!collapsed && (
        <div className="youtube-panel-body">
          <form onSubmit={submit} className="d-flex gap-2">
            <input
              className="form-control form-control-sm"
              value={input}
              onChange={event => setInput(event.target.value)}
              placeholder="Adresse de la playlist"
              aria-label="Adresse de la playlist YouTube"
            />
            <button type="submit" className="btn btn-sm btn-success" disabled={!input.trim()}>Charger</button>
          </form>

          {playlistId && (
            <>
              {track?.playlistInfo && (
                <div className="youtube-track">
                  <strong>{track.artist} — {track.title}</strong>
                  <small>{track.playlistInfo.name} · piste {track.playlistInfo.position} sur {track.playlistInfo.total}</small>
                  {track.playlistInfo.total === 200 && <small className="text-muted">Le lecteur intégré se limite aux 200 premiers titres.</small>}
                </div>
              )}
              <div className="youtube-actions">
                <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => player.current?.previousVideo()}>⏮ Précédente</button>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => player.current?.nextVideo()}>Suivante ⏭</button>
              </div>
              <div className="youtube-actions">
                <button type="button" className="btn btn-sm btn-outline-warning" onClick={foundTitle ? onForceHideTitle : onForceShowTitle}>
                  {foundTitle ? 'Masquer titre' : 'Afficher titre'}
                </button>
                <button type="button" className="btn btn-sm btn-outline-warning" onClick={foundArtist ? onForceHideArtist : onForceShowArtist}>
                  {foundArtist ? 'Masquer artiste' : 'Afficher artiste'}
                </button>
                <button type="button" className="btn btn-sm btn-outline-danger ms-auto" onClick={stop}>Arrêter YouTube</button>
              </div>
            </>
          )}
        </div>
      )}
    </aside>,
    document.body,
  );
};

export default YouTubePanel;
