import React, { useContext, useEffect, useState } from 'react';
import { SocketContext } from '../../contexts/SocketContext';

const REFRESH_MS = 2000;
// La ligne s'allume un peu avant d'être chantée, le temps de la lire
const LEAD_MS = 300;

type LyricsState = {
  lyrics: { synced: boolean; lines: { timeMs?: number; text: string }[] } | null;
  playback: { positionMs: number; durationMs: number; playing: boolean } | null;
  receivedAt: number;
};

export function useRoomLyrics(roomCode: string, found: boolean) {
  const socket = useContext(SocketContext)?.socket;
  const [state, setState] = useState<LyricsState | null>(null);

  useEffect(() => {
    if (!socket || !found) return;
    let disposed = false;
    let timeout: ReturnType<typeof setTimeout>;
    const request = () => {
      socket.timeout(20000).emit('spectator_lyrics', { roomCode }, (error: Error | null, response) => {
        if (disposed) return;
        if (!error) setState({ ...response, receivedAt: Date.now() });
        timeout = setTimeout(request, REFRESH_MS);
      });
    };
    request();
    return () => {
      disposed = true;
      clearTimeout(timeout);
      setState(null);
    };
  }, [socket, roomCode, found]);

  return found && state?.lyrics?.lines.length ? state : null;
}

function SpectatorLyrics({ lyrics, playback, receivedAt }: LyricsState) {
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(interval);
  }, []);

  const { synced, lines } = lyrics!;
  const position = playback
    ? playback.positionMs + (playback.playing ? Math.max(0, now - receivedAt) : 0)
    : 0;
  // Sans synchro fiable, le texte défile au prorata du morceau, sans désigner de ligne
  const current = synced
    ? lines.filter(line => line.timeMs! <= position + LEAD_MS).length - 1
    : Math.min(lines.length - 1, Math.floor(position / (playback?.durationMs || Infinity) * lines.length));

  return (
    <div className={`stage-lyrics ${synced ? 'synced' : ''}`}>
      {[current - 1, current, current + 1].map(index => (
        <p key={index} className={index === current ? 'current' : ''}>
          {lines[index]?.text || (index === current ? '♪' : '\u00a0')}
        </p>
      ))}
    </div>
  );
}

export default SpectatorLyrics;
