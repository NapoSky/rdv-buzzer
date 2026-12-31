import logger = require('../utils/logger');
import { alike, cleanTitle } from './lyricsService';
import type { Track } from '../types/game';

interface ItunesSong { artistName: string; trackName: string; releaseDate?: string }

export interface ReleaseYear {
  year: number;
  doubtful: boolean;
  /** Années à comparer quand les deux sources sont en désaccord. */
  yearSources?: { spotify: number; itunes: number };
}

const CACHE_SIZE = 50;
const RETRY_DELAY_MS = 30_000;
const cache = new Map<string, Promise<number | undefined>>();

async function lookup(artist: string, title: string) {
  const params = new URLSearchParams({ term: `${artist} ${title}`, entity: 'song', country: 'FR', limit: '50' });
  const response = await fetch(`https://itunes.apple.com/search?${params}`, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`iTunes a répondu ${response.status}`);
  const { results } = await response.json() as { results: ItunesSong[] };
  // Le plus pertinent, pas le plus ancien : des compilations portent des dates fantaisistes.
  // Les titres YouTube peuvent être "Titre - Artiste" : les deux sens sont acceptés.
  const song = results.find(({ trackName, artistName, releaseDate }) => releaseDate
    && ((alike(trackName, title) && alike(artistName, artist)) || (alike(trackName, artist) && alike(artistName, title))));
  return song && new Date(song.releaseDate).getUTCFullYear();
}

function itunesYear(artist: string, title: string) {
  const key = `${artist}\n${title}`;
  let result = cache.get(key);
  if (!result) {
    result = lookup(artist, title).catch(error => {
      logger.warn('YEAR_GAME', 'Année iTunes indisponible', { artist, title, error: String(error) });
      setTimeout(() => cache.delete(key), RETRY_DELAY_MS).unref();
      return undefined;
    });
    cache.set(key, result);
    if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value);
  }
  return result;
}

/** Année de sortie du morceau. Spotify donne celle de l'album joué, souvent une compilation : la plus ancienne l'emporte. */
export async function releaseYear({ artist, title, releaseYear: spotify }: Track): Promise<ReleaseYear | null> {
  const itunes = artist && title ? await itunesYear(artist.split(',')[0], cleanTitle(title)) : undefined;
  const years = [spotify, itunes].filter(Boolean);
  if (!years.length) return null;
  const year = Math.min(...years);
  if (spotify && itunes && spotify !== itunes) return { year, doubtful: true, yearSources: { spotify, itunes } };
  return { year, doubtful: false };
}
