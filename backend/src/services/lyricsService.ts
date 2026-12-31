import { parse as parseYaml } from 'yaml';
import roomModule = require('../models/Room');
import logger = require('../utils/logger');
import { roomMusicProviderId } from '../types/music';
import type { RoomState, Track } from '../types/game';

export interface LyricLine {
  timeMs?: number;
  text: string;
  words?: { timeMs: number; endMs: number; text: string }[];
  /** Ligne à deviner : son nombre de mots, à la place du texte. */
  masked?: number;
}

export interface Lyrics {
  synced: boolean;
  lines: LyricLine[];
}

interface LrclibRecord {
  trackName: string;
  artistName: string;
  duration: number;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
  hasWordSync?: boolean;
  lyricsfile?: string;
}

interface Timed {
  text: string;
  start_ms: number;
  end_ms?: number;
}

// Au-delà, les horodatages sont ceux d'une autre version du morceau (clip avec intro, edit radio...)
const SYNC_TOLERANCE_S = 3;
// Deux fiches qui commencent à moins d'une seconde d'écart partagent le même calage
const SAME_TIMING_MS = 1000;
// Un dernier mot sans fin connue ne doit pas se remplir pendant tout un pont instrumental
const MAX_LAST_WORD_MS = 3000;
const CACHE_SIZE = 50;
const RETRY_DELAY_MS = 30000;

const cache = new Map<string, Promise<LrclibRecord[]>>();
// Fin de la pause réclamée par lrclib : elle vaut pour tous les morceaux, pas seulement celui refusé
let pausedUntil = 0;

export const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function alike(a: string, b: string) {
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
  if (Date.now() < pausedUntil) throw new Error('lrclib a demandé une pause');
  const response = await fetch(`https://lrclib.net/api/search?${new URLSearchParams(params)}`, {
    headers: { 'User-Agent': 'rdv-buzzer (https://github.com/NapoSky/rdv-buzzer)' },
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 429 || response.status === 503) {
    const delay = Number(response.headers.get('retry-after')) * 1000 || RETRY_DELAY_MS;
    // lrclib demande un peu d'aléa pour que les clients bridés ne reviennent pas tous ensemble
    pausedUntil = Math.max(pausedUntil, Date.now() + delay * (1 + Math.random() * 0.3));
  }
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
      const pause = pausedUntil - Date.now();
      setTimeout(() => cache.delete(key), pause > 0 ? pause : RETRY_DELAY_MS).unref();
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

export function parseLyricsfile(source: string): LyricLine[] {
  const { lines = [] } = parseYaml(source) as { lines?: (Timed & { words?: Timed[] })[] };
  return lines.map(line => {
    const words = line.words ?? [];
    return {
      timeMs: line.start_ms,
      text: String(line.text).trim(),
      words: words.map((word, index) => ({
        timeMs: word.start_ms,
        endMs: word.end_ms ?? words[index + 1]?.start_ms
          ?? Math.min(line.end_ms ?? Infinity, word.start_ms + MAX_LAST_WORD_MS),
        text: String(word.text),
      })),
    };
  });
}

function wordLines(record: LrclibRecord) {
  if (!record.hasWordSync || !record.lyricsfile) return null;
  try {
    const lines = parseLyricsfile(record.lyricsfile);
    if (!lines.some(line => line.words.length)) return null;
    // Le Lyricsfile ne marque pas les ponts instrumentaux, contrairement aux lignes vides du LRC
    const breaks = parseLrc(record.syncedLyrics).filter(line => !line.text);
    return [...lines.filter(line => line.text), ...breaks].sort((a, b) => a.timeMs - b.timeMs);
  } catch (error) {
    logger.warn('LYRICS', 'Lyricsfile illisible', { title: record.trackName, error: String(error) });
    return null;
  }
}

export function selectLyrics(records: LrclibRecord[], durationMs?: number): Lyrics | null {
  const gap = (record: LrclibRecord) => durationMs ? Math.abs(record.duration - durationMs / 1000) : 0;
  const parsed = records.map(record => {
    const sung = parseLrc(record.syncedLyrics ?? '').filter(line => line.text);
    // Des fiches recopient les horodatages d'une version plus longue : leurs paroles débordent leur propre durée
    const overruns = sung.at(-1)?.timeMs > (record.duration + SYNC_TOLERANCE_S) * 1000;
    return { record, start: sung[0]?.timeMs, overruns };
  });

  // Les fiches d'une même durée ne s'accordent pas toujours : le calage le plus partagé l'emporte
  const usable = parsed.filter(({ record, start, overruns }) =>
    start !== undefined && !overruns && gap(record) <= SYNC_TOLERANCE_S);
  const agree = (a: number, b: number) => Math.abs(a - b) <= SAME_TIMING_MS;
  const support = new Map(usable.map(entry => [entry, usable.filter(other => agree(other.start, entry.start)).length]));
  usable.sort((a, b) => support.get(b) - support.get(a) || gap(a.record) - gap(b.record));

  if (usable.length) {
    const agreeing = usable.filter(entry => agree(entry.start, usable[0].start));
    const { record } = agreeing.find(entry => entry.record.hasWordSync) ?? usable[0];
    return { synced: true, lines: wordLines(record) ?? parseLrc(record.syncedLyrics) };
  }

  const fallback = parsed.sort((a, b) => Number(a.overruns) - Number(b.overruns) || gap(a.record) - gap(b.record))[0]?.record;
  if (!fallback) return null;
  const lines = fallback.plainLyrics
    ? fallback.plainLyrics.split('\n').map(text => ({ text: text.trim() }))
    : parseLrc(fallback.syncedLyrics).map(({ text }) => ({ text }));
  return { synced: false, lines: lines.filter(line => line.text) };
}

export function currentPlayback({ playback, currentTrack }: RoomState) {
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

/** Lignes horodatées du morceau en cours, vides sans synchro fiable. Elles contiennent la réponse. */
export const syncedLines = (room: RoomState) => trackLines(room.currentTrack, currentPlayback(room)?.durationMs);

export async function trackLines(track: Track | null, durationMs?: number): Promise<LyricLine[]> {
  if (!track?.artist || !track.title) return [];
  const lyrics = selectLyrics(await candidates(track.artist, cleanTitle(track.title)), durationMs);
  return lyrics?.synced ? lyrics.lines : [];
}

/** Pour l'admin, qui connaît déjà la réponse : le niveau de détail disponible, jamais le texte. */
export async function lyricsDetail(roomCode: string): Promise<'words' | 'lines' | 'plain' | 'none' | null> {
  const room = roomModule.Room.get(roomCode);
  const track = room?.currentTrack;
  if (!track?.artist || !track.title || !roomMusicProviderId(room.options)) return null;

  const records = await candidates(track.artist, cleanTitle(track.title));
  const lyrics = selectLyrics(records, currentPlayback(room)?.durationMs);
  if (!lyrics) return 'none';
  if (!lyrics.synced) return 'plain';
  return lyrics.lines.some(line => line.words?.length) ? 'words' : 'lines';
}
