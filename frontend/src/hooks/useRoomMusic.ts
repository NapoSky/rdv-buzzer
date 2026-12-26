import { useCallback, useEffect, useRef, useState } from 'react';
import { defaultMusicProvider, musicProviders, type MusicStatus } from '../services/music/providers';

export function useRoomMusic(roomCode: string, providerId: string | null) {
  const provider = providerId ? musicProviders.get(providerId) : defaultMusicProvider;
  const [status, setStatus] = useState<MusicStatus>({ connected: false });
  const requestId = useRef(0);

  const refreshStatus = useCallback(async () => {
    if (!roomCode || !provider) return false;
    const request = ++requestId.current;
    let next: MusicStatus;
    try {
      next = await provider.status(roomCode);
    } catch (error) {
      console.error('Erreur lors de la vérification du service musical:', error);
      next = { connected: false };
    }
    if (request === requestId.current) setStatus(next);
    return next.connected;
  }, [roomCode, provider]);

  useEffect(() => {
    setStatus({ connected: false });
    void refreshStatus();
    const onMessage = (event: MessageEvent) => {
      if (event.origin === window.location.origin && event.data?.type === provider?.connectionMessage) {
        void refreshStatus();
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      requestId.current++;
      window.removeEventListener('message', onMessage);
    };
  }, [provider, refreshStatus]);

  return { provider, status, refreshStatus };
}
