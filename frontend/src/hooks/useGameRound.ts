import { useEffect, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { subscribeToTrackChanges } from '../services/music/roomMusic';
import type { LyricsRound, WhoRound, YearRound } from '../types/game';

/** Manche en cours d'un mode de jeu ; l'admin seul reçoit la réponse avant la révélation. */
function useGameRound<T extends object>(
  socket: Socket | null | undefined,
  event: string,
  { merge, followsTrack = true }: { merge?: (previous: T | null, next: T) => T; followsTrack?: boolean } = {},
) {
  const [round, setRound] = useState<T | null>(null);

  useEffect(() => {
    if (!socket) return;
    const receive = (next: T) => {
      const receivedAt = Date.now();
      setRound(previous => ({ ...(merge?.(previous, next) ?? next), receivedAt }));
    };
    socket.on(event, receive);
    const stopTrackChanges = followsTrack ? subscribeToTrackChanges(socket, () => setRound(null)) : undefined;
    return () => {
      socket.off(event, receive);
      stopTrackChanges?.();
    };
  }, [socket, event, merge, followsTrack]);

  return round;
}

export const useLyricsRound = (socket?: Socket | null) => useGameRound<LyricsRound>(socket, 'lyrics_round');

// Les mises à jour du chrono sont communes à la salle. Seul l'état envoyé au retour du joueur contient son choix.
const mergeYearRound = (previous: YearRound | null, next: YearRound): YearRound =>
  previous && previous.id === next.id ? { ...next, mine: next.mine ?? previous.mine } : next;

export const useYearRound = (socket?: Socket | null) => useGameRound(socket, 'year_round', { merge: mergeYearRound });

const mergeWhoRound = (previous: WhoRound | null, next: WhoRound): WhoRound =>
  previous?.id === next.id && previous.number === next.number && previous.phase === next.phase
    ? { ...next, mine: next.mine ?? previous.mine }
    : next;

/** Cette manche lance elle-même ses morceaux : un changement de piste ne l'efface pas. */
export const useWhoRound = (socket?: Socket | null) => useGameRound(socket, 'who_round', { merge: mergeWhoRound, followsTrack: false });
