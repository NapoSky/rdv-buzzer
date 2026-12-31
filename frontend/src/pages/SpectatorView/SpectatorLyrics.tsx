import React, { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SocketContext } from '../../contexts/SocketContext';
import { cn } from '../../components/ui/cn';
import { LyricsBlanks } from '../../components/shared/LyricsGap';
import type { LyricsRound } from '../../types/game';

const REFRESH_MS = 2000;
// La ligne s'allume un peu avant d'être chantée, le temps de la lire
const LEAD_MS = 300;

type Playback = { positionMs: number; durationMs: number; playing: boolean };

type LyricsState = {
  lyrics: {
    synced: boolean;
    lines: { timeMs?: number; text: string; words?: { timeMs: number; endMs: number; text: string }[]; masked?: number }[];
  } | null;
  playback: Playback | null;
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

/** `round` : une autre manche ou ligne à deviner change ce que le serveur laisse voir. */
export function useRoomLyrics(roomCode: string, trackId: string | undefined, wanted: boolean, round: LyricsRound | 'listening' | 'year' | null) {
  const socket = useContext(SocketContext)?.socket;
  const [state, setState] = useState<LyricsState | null>(null);

  useEffect(() => {
    if (!socket || !wanted) return;
    let disposed = false;
    let timeout: ReturnType<typeof setTimeout>;
    const updatePlayback = ({ trackId: reportedTrackId, ...playback }: Playback & { trackId: string }) => {
      if (reportedTrackId !== trackId) return;
      const receivedAt = Date.now();
      setState(previous => previous && { ...previous, playback, receivedAt });
    };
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
    socket.on('music_playback', updatePlayback);
    request();
    return () => {
      disposed = true;
      clearTimeout(timeout);
      socket.off('music_playback', updatePlayback);
      setState(null);
    };
  }, [socket, roomCode, trackId, wanted, round]);

  return wanted && state?.lyrics?.lines.length ? state : null;
}

const lineClass = 'tw:m-0 tw:[transition:opacity_0.35s,transform_0.35s]';
const NOTE_DELAYS = ['', 'tw:[animation-delay:-1.3s]!', 'tw:[animation-delay:-1s]!'];

function WaitingNotes({ paused }: { paused: boolean }) {
  return <>{['♪', '♫', '♪'].map((note, rank) => (
    <span
      key={rank}
      className={cn('tw:mx-[0.3em] tw:inline-block tw:text-(--lyrics-sung) tw:animate-note-float', NOTE_DELAYS[rank], paused && 'tw:[animation-play-state:paused]!')}
    >
      {note}
    </span>
  ))}</>;
}

/** `complete` : la jaquette colore le fond, sombre dans les deux thèmes. */
function SpectatorLyrics({ lyrics, playback, receivedAt, wordByWord, complete }: LyricsState & { wordByWord: boolean; complete: boolean }) {
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (!playback?.playing) return;
    let frame = requestAnimationFrame(function tick() {
      setNow(Date.now());
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playback?.playing]);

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

  // Toutes les lignes se suivent : la liste glisse pour centrer celle en cours.
  // La taille change par mise à l'échelle : le texte ne se recoupe jamais en cours de route.
  return (
    <div
      className={cn(
        'tw:relative tw:h-[25vh] tw:w-full tw:shrink-0 tw:overflow-hidden tw:text-center tw:text-[min(5.2vh,calc(7*var(--u)))] tw:font-extrabold tw:leading-[1.2] tw:wrap-anywhere tw:[mask-image:linear-gradient(transparent,#000_10%,#000_90%,transparent)] tw:animate-lyrics-in',
        complete ? 'tw:text-white tw:[--lyrics-sung:#fbbf24] tw:[text-shadow:0_3px_12px_rgba(0,0,0,0.6)]' : 'tw:[--lyrics-sung:#d97706]',
      )}
    >
      <div className="tw:absolute tw:top-1/2 tw:right-0 tw:left-0 tw:[&.ready]:[transition:transform_0.35s_ease-in-out]" ref={scroll}>
        {lines.map((line, index) => {
          const isCurrent = index === current;
          const near = Math.abs(index - current) === 1;
          return (
            <p
              key={index}
              className={cn(
                lineClass,
                synced && isCurrent ? 'tw:opacity-100 tw:[transform:none]' : 'tw:[transform:scale(0.7)]',
                !(synced && isCurrent) && (isCurrent || near ? (synced ? 'tw:opacity-55' : 'tw:opacity-90') : 'tw:opacity-0'),
                complete && isCurrent && 'tw:[filter:drop-shadow(0_3px_6px_rgba(0,0,0,0.6))]',
              )}
            >
              {wordByWord && line.words?.length && (isCurrent || index === current - 1)
                // Le mot se remplit au fil du chant ; l'ombre passe par un filtre car le texte est détouré
                ? line.words.map((word, rank) => (
                  <span
                    key={rank}
                    className="tw:bg-[linear-gradient(90deg,var(--lyrics-sung)_var(--sung),currentColor_var(--sung))] tw:bg-clip-text tw:[-webkit-text-fill-color:transparent] tw:[text-shadow:none]"
                    style={{ '--sung': `${sung(word, showAt[index + 1])}%` } as React.CSSProperties}
                  >
                    {word.text}
                  </span>
                ))
                // En attendant le chant, les notes dansent l'une après l'autre
                : line.masked ? <LyricsBlanks count={line.masked} /> : line.text || (isCurrent ? <WaitingNotes paused={!playback?.playing} /> : '\u00a0')}
            </p>
          );
        })}
      </div>
    </div>
  );
}

export default SpectatorLyrics;
