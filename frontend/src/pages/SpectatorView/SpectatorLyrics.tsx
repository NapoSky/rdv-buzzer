import React, { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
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

  const scroll = useRef<HTMLDivElement>(null);
  const { synced } = lyrics!;
  // Une ligne vide en tête porte les notes de l'intro
  const lines = synced ? [{ timeMs: -Infinity, text: '' }, ...lyrics!.lines] : lyrics!.lines;
  const position = playback
    ? playback.positionMs + (playback.playing ? Math.max(0, now - receivedAt) : 0)
    : 0;
  // Une ligne arrive un peu en avance, sans jamais écourter le dernier mot de la précédente
  const showAt = lines.map((line, index) => Math.min(
    line.timeMs!,
    Math.max(line.timeMs! - LEAD_MS, lines[index - 1]?.words?.at(-1)?.endMs ?? -Infinity),
  ));
  // Sans synchro fiable, le texte défile au prorata du morceau, sans désigner de ligne
  const current = synced
    ? showAt.filter(time => time <= position).length - 1
    : Math.min(lines.length - 1, Math.floor(position / (playback?.durationMs || Infinity) * lines.length));
  const sung = (word: { timeMs: number; endMs: number }, until = Infinity) =>
    Math.min(1, Math.max(0, (position - word.timeMs) / Math.max(1, Math.min(word.endMs, until) - word.timeMs))) * 100;

  useLayoutEffect(() => {
    const list = scroll.current!;
    const line = list.children[current] as HTMLElement | undefined;
    if (!line) return;
    list.style.transform = `translateY(${-(line.offsetTop + line.offsetHeight / 2)}px)`;
    // Le premier placement est immédiat : sinon le texte traverserait l'écran à l'apparition
    if (!list.classList.contains('ready')) {
      list.getBoundingClientRect();
      list.classList.add('ready');
    }
  });

  return (
    <div className={`stage-lyrics ${synced ? 'synced' : ''} ${playback?.playing ? '' : 'paused'}`}>
      <div className="lyrics-scroll" ref={scroll}>
        {lines.map((line, index) => (
          <p key={index} className={index === current ? 'current' : Math.abs(index - current) === 1 ? 'near' : ''}>
            {line.words?.length && (index === current || index === current - 1)
              ? line.words.map((word, rank) => (
                <span
                  key={rank}
                  className="word"
                  style={{ '--sung': `${sung(word, showAt[index + 1])}%` } as React.CSSProperties}
                >
                  {word.text}
                </span>
              ))
              : line.text || (index === current ? <WaitingNotes /> : '\u00a0')}
          </p>
        ))}
      </div>
    </div>
  );
}

export default SpectatorLyrics;
