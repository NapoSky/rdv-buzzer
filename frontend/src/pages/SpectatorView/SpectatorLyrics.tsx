import React, { useContext, useEffect, useState } from 'react';
import { SocketContext } from '../../contexts/SocketContext';

const REFRESH_MS = 2000;
// La ligne s'allume un peu avant d'être chantée, le temps de la lire
const LEAD_MS = 300;

type LyricsState = {
  lyrics: {
    synced: boolean;
    lines: { timeMs?: number; text: string; words?: { timeMs: number; endMs: number; text: string }[] }[];
  } | null;
  playback: { positionMs: number; durationMs: number; playing: boolean } | null;
  receivedAt: number;
};

// Les relevés oscillent de quelques dixièmes : on les lisse, sinon la couleur recule dans un mot
function smooth(previous: LyricsState | null, next: LyricsState): LyricsState {
  if (!previous?.playback?.playing || !next.playback?.playing) return next;
  const expected = previous.playback.positionMs + next.receivedAt - previous.receivedAt;
  const drift = next.playback.positionMs - expected;
  if (Math.abs(drift) > 500) return next;
  return { ...next, playback: { ...next.playback, positionMs: expected + drift / 4 } };
}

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
        if (!error) {
          const next = { ...response, receivedAt: Date.now() };
          setState(previous => smooth(previous, next));
        }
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

function WaitingNotes() {
  return <>{['♪', '♫', '♪'].map((note, rank) => <span key={rank} className="note">{note}</span>)}</>;
}

function SpectatorLyrics({ lyrics, playback, receivedAt }: LyricsState) {
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    let frame = requestAnimationFrame(function tick() {
      setNow(Date.now());
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const { synced, lines } = lyrics!;
  const position = playback
    ? playback.positionMs + (playback.playing ? Math.max(0, now - receivedAt) : 0)
    : 0;
  // Sans synchro fiable, le texte défile au prorata du morceau, sans désigner de ligne
  const current = synced
    ? lines.filter(line => line.timeMs! <= position + LEAD_MS).length - 1
    : Math.min(lines.length - 1, Math.floor(position / (playback?.durationMs || Infinity) * lines.length));
  const sung = (word: { timeMs: number; endMs: number }) =>
    Math.min(1, Math.max(0, (position - word.timeMs) / Math.max(1, word.endMs - word.timeMs))) * 100;

  return (
    <div className={`stage-lyrics ${synced ? 'synced' : ''} ${playback?.playing ? '' : 'paused'}`}>
      {[current - 1, current, current + 1].map(index => (
        <p key={index} className={index === current ? 'current' : ''}>
          {index === current && lines[index]?.words?.length
            ? lines[index].words.map((word, rank) => (
              <span
                key={rank}
                className="word"
                style={{ '--sung': `${sung(word)}%` } as React.CSSProperties}
              >
                {word.text}
              </span>
            ))
            : lines[index]?.text || (index === current ? <WaitingNotes /> : '\u00a0')}
        </p>
      ))}
    </div>
  );
}

export default SpectatorLyrics;
