import type { Track } from '../../types/game';

const WIKIPEDIA = 'https://en.wikipedia.org';
const LOOKUP_TIMEOUT_MS = 2_500;

type WikipediaLookup = { title: string; artist: string; searchUrl: string };

interface WikipediaPage {
  ns: number;
  pageid: number;
  title: string;
  extract?: string;
  pageprops?: { disambiguation?: string };
}

export function wikipediaLookup({ title = '', artist = '' }: Track): WikipediaLookup | null {
  const rawTitle = title.trim();
  if (!rawTitle || rawTitle === 'Titre indisponible') return null;

  // Certaines pistes incluent encore « Artiste - » dans le champ titre.
  const primaryArtist = artist.split(',')[0].trim();
  const prefixed = rawTitle.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  const hasArtistPrefix = prefixed && [artist.trim(), primaryArtist]
    .some(name => prefixed[1].localeCompare(name, undefined, { sensitivity: 'base' }) === 0);
  const songTitle = hasArtistPrefix ? prefixed[2] : rawTitle;

  const cleanedTitle = songTitle
    .replace(/\s*[([][^)\]]*\b(feat|ft|remaster(ed)?|version|edit|mix|live|mono|stereo)\b[^)\]]*[)\]]/gi, '')
    .replace(/\s+[-–—]\s+(?:\d{4}\s+)?remaster(?:ed)?(?:\s+\d{4})?$/i, '')
    .trim() || songTitle;
  const search = [cleanedTitle, primaryArtist].filter(Boolean).join(' ');
  const params = new URLSearchParams({ search, fulltext: '1' });
  return { title: cleanedTitle, artist: primaryArtist, searchUrl: `${WIKIPEDIA}/w/index.php?${params}` };
}

function normalizedName(value: string) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function matchesSong(page: WikipediaPage, title: string, artist: string) {
  if (page.ns !== 0 || !Number.isSafeInteger(page.pageid) || page.pageid <= 0 || page.pageprops?.disambiguation !== undefined) return false;

  const pageTitle = normalizedName(page.title);
  const songPageTitle = normalizedName(page.title.replace(/\s+\([^()]*\b(song|single)\)$/i, ''));
  if (pageTitle !== title && songPageTitle !== title) return false;

  // L'introduction doit créditer l'artiste pour le morceau. Une mention ailleurs ne suffit pas.
  const definition = page.extract?.match(/^.{0,150}?\b(?:is|was)\s+(.+)/i)?.[1] ?? '';
  const sentence = definition.split(/[.!?]\s/, 1)[0];
  const credit = sentence.match(/^.{0,95}?\b(?:song|single|track)\b[^,;]{0,80}?\bby\s+([^,;]+)/i)?.[1] ?? '';
  return ` ${normalizedName(credit)} `.includes(` ${artist} `);
}

export async function resolveWikipedia({ title, artist, searchUrl }: WikipediaLookup): Promise<string> {
  const titleKey = normalizedName(title);
  const artistKey = normalizedName(artist);
  if (!titleKey || !artistKey) return searchUrl;

  const phrase = (value: string) => `"${value.replace(/["\\]/g, ' ')}"`;
  const params = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: `intitle:${phrase(title)} ${phrase(artist)}`,
    gsrnamespace: '0',
    gsrlimit: '5',
    prop: 'extracts|pageprops',
    ppprop: 'disambiguation',
    exintro: '1',
    explaintext: '1',
    exchars: '600',
    exlimit: '5',
    format: 'json',
    formatversion: '2',
    origin: '*',
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);
  try {
    const response = await fetch(`${WIKIPEDIA}/w/api.php?${params}`, {
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) return searchUrl;

    const result: { query?: { pages?: WikipediaPage[] } } = await response.json();
    const matches = result.query?.pages?.filter(page => matchesSong(page, titleKey, artistKey));
    return matches?.length === 1 ? `${WIKIPEDIA}/w/index.php?curid=${matches[0].pageid}` : searchUrl;
  } catch {
    return searchUrl;
  } finally {
    clearTimeout(timeout);
  }
}
