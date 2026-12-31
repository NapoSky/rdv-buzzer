import { useEffect, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { subscribeToTrackChanges } from '../services/music/roomMusic';
import type { LyricsRound, WhoRound, YearRound } from '../types/game';

/** Manche en cours d'un mode de jeu ; l'admin seul reçoit la réponse avant la révélation. */
function useGameRound<T extends object>(socket: Socket | null | undefined, event: string, followsTrack = true) {
  const [round, setRound] = useState<T | null>(null);

  useEffect(() => {
    if (!socket) return;
    const receive = (next: T) => setRound({ ...next, receivedAt: Date.now() });
    socket.on(event, receive);
    const stopTrackChanges = followsTrack ? subscribeToTrackChanges(socket, () => setRound(null)) : undefined;
    return () => {
      socket.off(event, receive);
      stopTrackChanges?.();
    };
  }, [socket, event, followsTrack]);

  return round;
}

export const useLyricsRound = (socket?: Socket | null) => useGameRound<LyricsRound>(socket, 'lyrics_round');
export const useYearRound = (socket?: Socket | null) => useGameRound<YearRound>(socket, 'year_round');
/** Cette manche lance elle-même ses morceaux : un changement de piste ne l'efface pas. */
export const useWhoRound = (socket?: Socket | null) => useGameRound<WhoRound>(socket, 'who_round', false);
