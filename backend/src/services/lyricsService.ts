import roomModule = require('../models/Room');
import logger = require('../utils/logger');
import { roomMusicProviderId } from '../types/music';
import type { RoomState } from '../types/game';

export interface Lyrics {
  synced: boolean;
  lines: { timeMs?: number; text: string }[];
}

interface LrclibRecord {
  trackName: string;
  artistName: string;
  duration: number;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}

// Au-delà, les horodatages sont ceux d'une autre version du morceau (clip avec intro, edit radio...)
const SYNC_TOLERANCE_S = 3;
const CACHE_SIZE = 100;
const RETRY_DELAY_MS = 30000;

const cache = new Map<string, Promise<LrclibRecord[]>>();

const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function alike(a: string, b: string) {
  const [x, y] = [normalize(a), normalize(b)];
  return !!x && !!y && (` ${x} `.includes(` ${y} `) || ` ${y} `.includes(` ${x} `));
}

export function cleanTitle(title: string) {
  return title
    .replace(/\s*[([][^)\]]*\b(feat|ft|with|remaster(ed)?|version|edit|mix|live|mono|stereo)\b[^)\]]*[)\]]/gi, '')
    .replace(/\s+-\s+[^-]*\b(remaster(ed)?|version|edit|mix|live|mono|stereo|from|bonus)\b.*$/i, '')
    .trim() || title;
}

async function search(params: Record<string, string>) {
  const response = await fetch(`https://lrclib.net/api/search?${new URLSearchParams(params)}`, {
    headers: { 'User-Agent': 'rdv-buzzer (https://github.com/NapoSky/rdv-buzzer)' },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`lrclib a répondu ${response.status}`);
  return await response.json() as LrclibRecord[];
}

async function lookup(artist: string, title: string) {
  const mainArtist = artist.split(',')[0];
  // Les titres YouTube peuvent être "Titre - Artiste" : les deux sens sont acceptés.
  const matching = (records: LrclibRecord[]) => records.filter(record =>
    !record.instrumental && (record.syncedLyrics || record.plainLyrics)
    && ((alike(record.trackName, title) && alike(record.artistName, mainArtist))
      || (alike(record.trackName, mainArtist) && alike(record.artistName, title))));

  const found = matching(await search({ track_name: title, artist_name: mainArtist }));
  return found.length ? found : matching(await search({ q: `${mainArtist} ${title}` }));
}

function candidates(artist: string, title: string) {
  const key = `${artist}\n${title}`;
  let result = cache.get(key);
  if (!result) {
    result = lookup(artist, title);
    cache.set(key, result);
    if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value);
    result.catch(error => {
      logger.warn('LYRICS', 'Paroles indisponibles', { artist, title, error: String(error) });
      setTimeout(() => cache.delete(key), RETRY_DELAY_MS).unref();
    });
  }
  return result;
}

export function parseLrc(lrc: string) {
  return lrc.split('\n').flatMap(row => {
    const [, stamps, text] = row.match(/^((?:\[\d+:\d+(?:\.\d+)?\])+)(.*)$/) ?? [];
    return Array.from((stamps ?? '').matchAll(/\[(\d+):([\d.]+)\]/g), ([, minutes, seconds]) => ({
      timeMs: Math.round((Number(minutes) * 60 + Number(seconds)) * 1000),
      text: text.trim(),
    }));
  }).sort((a, b) => a.timeMs - b.timeMs);
}

export function selectLyrics(records: LrclibRecord[], durationMs?: number): Lyrics | null {
  const gap = (record: LrclibRecord) => durationMs ? Math.abs(record.duration - durationMs / 1000) : 0;
  // Des fiches recopient les horodatages d'une version plus longue : leurs paroles débordent leur propre durée
  const overruns = (record: LrclibRecord) =>
    parseLrc(record.syncedLyrics ?? '').filter(line => line.text).at(-1)?.timeMs > (record.duration + SYNC_TOLERANCE_S) * 1000;
  const closest = [...records].sort((a, b) => Number(overruns(a)) - Number(overruns(b)) || gap(a) - gap(b));

  const synced = closest.find(record => record.syncedLyrics && !overruns(record) && gap(record) <= SYNC_TOLERANCE_S);
  if (synced) return { synced: true, lines: parseLrc(synced.syncedLyrics) };

  const fallback = closest[0];
  if (!fallback) return null;
  const lines = fallback.plainLyrics
    ? fallback.plainLyrics.split('\n').map(text => ({ text: text.trim() }))
    : parseLrc(fallback.syncedLyrics).map(({ text }) => ({ text }));
  return { synced: false, lines: lines.filter(line => line.text) };
}

function currentPlayback({ playback, currentTrack }: RoomState) {
  if (!playback || playback.trackId !== currentTrack?.id) return null;
  const { positionMs, durationMs, playing, at } = playback;
  return { positionMs: positionMs + (playing ? Date.now() - at : 0), durationMs, playing };
}

const nothing = { lyrics: null, playback: null };

/** Les paroles contiennent souvent le titre : rien ne sort tant que tout n'est pas trouvé. */
export async function roomLyrics(roomCode: string) {
  const room = roomModule.Room.get(roomCode);
  const track = room?.currentTrack;
  const allowed = () => room.trackIsFullyFound && room.options.lyricsEnabled !== false;
  if (!room || !allowed() || !track?.artist || !track.title || !roomMusicProviderId(room.options)) return nothing;

  const records = await candidates(track.artist, cleanTitle(track.title));
  // Le morceau, la révélation ou le réglage ont pu changer pendant la recherche
  if (room.currentTrack !== track || !allowed()) return nothing;

  const playback = currentPlayback(room);
  return { lyrics: selectLyrics(records, playback?.durationMs), playback };
}
