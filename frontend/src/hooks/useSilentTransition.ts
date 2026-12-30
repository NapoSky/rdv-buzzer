import { useRef } from 'react';
import type { MusicPlayback } from '../services/music/providers';

// Spotify applique le saut avec du retard : le son ne revient que 1,5 s après
const SETTLE_MS = 1500;
// L'ordre des commandes n'est pas garanti : la coupure doit précéder le changement de morceau
const APPLY_MS = 300;
// Morceau qui n'arrive pas, serveur muet : le son revient quoi qu'il arrive
const SILENCE_LIMIT_MS = 12_000;

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

type Command = (roomCode: string) => Promise<unknown>;

/** Tait la musique le temps de placer un nouveau morceau, pour ne pas entendre son début. */
export function useSilentTransition(
  provider: MusicPlayback | undefined,
  roomCode: string,
  run: (command: Command, playingAfter?: boolean) => Promise<void>,
) {
  const silenced = useRef<'muted' | 'paused' | null>(null);
  // Couper, placer et rétablir sont des appels réseau qui ne doivent pas se doubler
  const queue = useRef(Promise.resolve());
  const limit = useRef<ReturnType<typeof setTimeout>>(undefined);

  const enqueue = (task: () => Promise<void>) => {
    queue.current = queue.current.then(task).catch(error => console.error('Transition musicale :', error));
    return queue.current;
  };

  /** Place le lecteur, puis rend le son. */
  const restore = (place?: Command) => enqueue(async () => {
    clearTimeout(limit.current);
    if (place) await run(place);
    const state = silenced.current;
    silenced.current = null;
    if (!state || !provider) return;
    await pause(SETTLE_MS);
    if (state === 'paused') await run(provider.play, true);
    else await provider.unmute(roomCode);
  });

  /** `orPause` : à défaut de pouvoir couper le volume, met en pause. */
  const silence = (orPause = false) => enqueue(async () => {
    if (!provider) return;
    if (!silenced.current) {
      const muted = await provider.mute(roomCode) as { success?: boolean } | undefined;
      if (muted?.success !== false) {
        silenced.current = 'muted';
        await pause(APPLY_MS);
      } else if (orPause) {
        await run(provider.pause, false);
        silenced.current = 'paused';
      } else return;
    }
    clearTimeout(limit.current);
    limit.current = setTimeout(() => void restore(), SILENCE_LIMIT_MS);
  });

  return { silence, restore };
}
