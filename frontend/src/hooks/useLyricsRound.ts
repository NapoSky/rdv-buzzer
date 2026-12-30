import { useEffect, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { subscribeToTrackChanges } from '../services/music/roomMusic';
import type { LyricsRound } from '../types/game';

/** Manche « Finis les paroles » en cours ; l'admin seul reçoit la réponse avant la révélation. */
export function useLyricsRound(socket?: Socket | null) {
  const [round, setRound] = useState<LyricsRound | null>(null);

  useEffect(() => {
    if (!socket) return;
    const receive = (next: LyricsRound) => setRound({ ...next, receivedAt: Date.now() });
    socket.on('lyrics_round', receive);
    const stopTrackChanges = subscribeToTrackChanges(socket, () => setRound(null));
    return () => {
      socket.off('lyrics_round', receive);
      stopTrackChanges();
    };
  }, [socket]);

  return round;
}
