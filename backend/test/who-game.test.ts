import type { Server, Socket } from 'socket.io';
import roomModule = require('../src/models/Room');
import logger = require('../src/utils/logger');
import spotify = require('../src/services/spotifyService');
import { publishMusicTrack } from '../src/services/musicTrack';
import { attachWhoGameHandlers, sendWhoRound } from '../src/services/whoGameService';
import { whoThemes } from '../src/services/whoThemes';

const { Room, defaultRoomOptions } = roomModule;
const roomCode = 'QUIMI';
const catalogue = ['a', 'b', 'c'].map(id => ({ id, artist: `Artiste ${id}`, title: `Titre ${id}`, durationMs: 200_000 }));

const events: { target: string; name: string; payload: any }[] = [];
const server = {
  to: (target: string) => ({ emit: (name: string, payload?: unknown) => events.push({ target, name, payload }) }),
} as unknown as Server;
const last = () => events.filter(({ name }) => name === 'who_round').at(-1)?.payload;

type Ask = (name: string, data?: object) => Promise<any>;
function as(id: string): Ask {
  const handlers: Record<string, (...args: any[]) => void> = {};
  attachWhoGameHandlers({ id, on: (name: string, handler: () => void) => { handlers[name] = handler; } } as unknown as Socket, server);
  return (name, data = {}) => new Promise(resolve => handlers[name]({ roomCode, ...data }, resolve));
}
const playback = (trackId: string, playing = true) => { Room.get(roomCode).playback = { trackId, positionMs: 0, durationMs: 200_000, playing, at: Date.now() }; };
const score = (pseudo: string) => Room.get(roomCode).players[pseudo].score;

let admin: Ask, aline: Ask, bruno: Ask, chloe: Ask;
let play: jest.SpyInstance;
beforeEach(() => {
  jest.useFakeTimers({ now: Date.UTC(2026, 11, 31) });
  jest.spyOn(logger, 'warn').mockImplementation(() => {});
  jest.spyOn(Room, 'persistToRedis').mockResolvedValue(undefined as never);
  jest.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json([]));
  jest.spyOn(spotify, 'searchTracks').mockResolvedValue({ tracks: catalogue, more: true });
  jest.spyOn(spotify, 'isRoomConnected').mockReturnValue(true);
  jest.spyOn(spotify, 'pausePlayback').mockResolvedValue({ success: true });
  play = jest.spyOn(spotify, 'playTrack').mockResolvedValue({ success: true });
  events.length = 0;
  Room.create(roomCode, 'admin', { ...defaultRoomOptions, roomType: 'Standard', musicProvider: 'spotify', whoGame: true });
  const player = { score: 0, isAdmin: false, buzzed: false, disconnected: false };
  Room.addPlayer(roomCode, 'admin', { ...player, pseudo: 'Admin', isAdmin: true });
  for (const pseudo of ['Aline', 'Bruno', 'Chloé']) Room.addPlayer(roomCode, pseudo, { ...player, pseudo });
  [admin, aline, bruno, chloe] = ['admin', 'Aline', 'Bruno', 'Chloé'].map(as);
});
afterEach(() => {
  Room.delete(roomCode);
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const themesOf = () => {
  let themes: string[];
  sendWhoRound({ id: 'x', emit: (_: string, round: any) => { themes = round.themes; } } as unknown as Socket, roomCode);
  return themes;
};
const start = () => admin('who_next', { phase: 'lobby', number: 0 });
async function twoPicks() {
  await start();
  const themes = themesOf();
  await aline('who_search', { query: 'titre' });
  expect(await aline('who_pick', { theme: themes[0], trackId: 'a' })).toEqual({ success: true });
  expect(await bruno('who_pick', { theme: themes[1], trackId: 'b' })).toEqual({ success: true });
  return themes;
}

test('has 130 short themes, and draws a standard mix, without repeats until they run out', async () => {
  const all = Object.values(whoThemes).flat();
  expect(new Set(all).size).toBe(130);
  expect(all.filter(theme => theme.length > 45)).toEqual([]);

  const seen: string[] = [];
  await start();
  for (let game = 0; game < 17; game++) {
    const themes = themesOf();
    expect([whoThemes.wtf, whoThemes.chill, whoThemes.perso].map(family => themes.filter(theme => family.includes(theme)).length)).toEqual([2, 1, 1]);
    seen.push(...themes);
    await admin('who_themes');
  }
  expect(new Set(seen).size).toBe(seen.length);
  expect(new Set(themesOf()).size).toBe(4);
});

test('waits for the admin, then gives a minute, even out of a pause', async () => {
  expect(themesOf()).toEqual([]);
  expect(await aline('who_search', { query: 'titre' })).toHaveProperty('error');
  jest.mocked(spotify.isRoomConnected).mockReturnValueOnce(false);
  expect((await start()).error).toContain('Spotify');

  Room.get(roomCode).paused = true;
  await start();
  expect(Room.get(roomCode).paused).toBe(false);
  expect(last()).toMatchObject({ phase: 'picking', expected: 3, totalMs: 60_000, remainingMs: 60_000, running: true });
  expect(last().themes).toHaveLength(4);

  // Personne n'a choisi : une minute de plus, sans lancer de musique
  await jest.advanceTimersByTimeAsync(61_000);
  expect(play).not.toHaveBeenCalled();
  expect(last()).toMatchObject({ phase: 'picking', notice: expect.stringContaining('au moins 2') });
});

test('lets the admin change the time to pick, even while it runs', async () => {
  await admin('who_settings', { settings: { whoPickSeconds: 90 } });
  await twoPicks();
  expect(last()).toMatchObject({ totalMs: 90_000 });
  await jest.advanceTimersByTimeAsync(10_000);
  await admin('who_settings', { settings: { whoPickSeconds: 105 } });
  expect(last()).toMatchObject({ totalMs: 105_000, remainingMs: 95_000 });
  expect(events.filter(({ name }) => name === 'room_options_updated').at(-1).payload.whoPickSeconds).toBe(105);
  await admin('who_settings', { settings: { whoPickSeconds: 1 } });
  expect(last()).toMatchObject({ phase: 'picking', totalMs: 15_000, remainingMs: 5_000 });
  await admin('who_settings', { settings: { whoPickSeconds: 9_999 } });
  expect(last().totalMs).toBe(300_000);
  expect(await admin('who_settings', { settings: { whoPickSeconds: 'dix' } })).toHaveProperty('error');
  expect(await aline('who_settings', { settings: { whoPickSeconds: 90 } })).toHaveProperty('error');
});

test('updates the live countdown without restarting it and keeps the settings for later phases', async () => {
  await admin('who_settings', { settings: { whoAnswerSeconds: 40 } });
  await twoPicks();
  expect(last()).toMatchObject({ phase: 'picking', totalMs: 60_000 });
  await admin('who_next', { phase: 'picking', number: 0 });
  expect(last()).toMatchObject({ phase: 'guessing', totalMs: 40_000, remainingMs: 40_000 });

  playback(play.mock.calls[0][1]);
  await jest.advanceTimersByTimeAsync(10_100);
  expect(await aline('who_settings', { settings: { whoAnswerSeconds: 90 } })).toHaveProperty('error');
  await admin('who_settings', { settings: { whoPickSeconds: 75, whoRounds: 4, whoNextSeconds: 20 } });
  expect(last()).toMatchObject({ phase: 'guessing', rounds: 4, totalMs: 40_000, remainingMs: 30_000 });
  await admin('who_settings', { settings: { whoAnswerSeconds: 45 } });
  expect(last()).toMatchObject({ totalMs: 45_000, remainingMs: 35_000 });
  expect(events.filter(({ name }) => name === 'room_options_updated').at(-1).payload.whoAnswerSeconds).toBe(45);

  await admin('who_settings', { settings: { whoAnswerSeconds: 1 } });
  expect(last()).toMatchObject({ phase: 'guessing', totalMs: 5_000, remainingMs: 3_000 });
  await jest.advanceTimersByTimeAsync(3_600);
  expect(last()).toMatchObject({ phase: 'revealed', totalMs: 20_000, remainingMs: 20_000 });
  await jest.advanceTimersByTimeAsync(2_000);
  await admin('who_settings', { settings: { whoNextSeconds: 25 } });
  expect(last()).toMatchObject({ phase: 'revealed', totalMs: 25_000, remainingMs: 23_000 });
  await admin('who_next', { phase: 'revealed', number: 1 });
  expect(last()).toMatchObject({ phase: 'guessing', totalMs: 5_000, remainingMs: 5_000 });
  await admin('who_settings', { settings: { whoAnswerSeconds: 999 } });
  expect(last()).toMatchObject({ totalMs: 120_000, remainingMs: 120_000 });
});

test('draws from the chosen family only', async () => {
  const drawn: string[] = [];
  await admin('who_settings', { settings: { whoFamily: 'chill' } });
  await start();
  for (let i = 0; i < 4; i++) {
    drawn.push(...last().themes);
    await admin('who_themes');
  }
  expect(new Set(drawn).size).toBe(16);
  expect(drawn.every(theme => whoThemes.chill.includes(theme))).toBe(true);
  expect(await admin('who_settings', { settings: { whoFamily: 'toString' } })).toHaveProperty('error');
  expect(Room.get(roomCode).options.whoFamily).toBe('chill');
});

test('draws four different families with « tout »', async () => {
  await admin('who_settings', { settings: { whoFamily: 'tout' } });
  await start();
  const seen = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const families = last().themes.map(theme => Object.entries(whoThemes).find(([, themes]) => themes.includes(theme))[0]);
    expect(new Set(families).size).toBe(4);
    families.forEach(family => seen.add(family));
    await admin('who_themes');
  }
  expect(seen.size).toBe(6);
});

test('shares searches between players, pages them, and slows down a flood', async () => {
  await start();
  const search = jest.mocked(spotify.searchTracks);
  expect(await aline('who_search', { query: 'Titre' })).toEqual({ tracks: catalogue, more: true });
  expect(await bruno('who_search', { query: ' titre ' })).toEqual({ tracks: catalogue, more: true });
  expect(search).toHaveBeenCalledTimes(1);
  await aline('who_search', { query: 'titre', offset: 10 });
  expect(search).toHaveBeenLastCalledWith(roomCode, 'titre', 10);
  expect(await aline('who_search', { query: 'titre', offset: 5_000 })).toMatchObject({ more: false });
  expect(search).toHaveBeenLastCalledWith(roomCode, 'titre', 90);

  for (let i = 0; i < 12; i++) expect(await aline('who_search', { query: `essai ${i}` })).toHaveProperty('tracks');
  expect((await aline('who_search', { query: 'encore' })).error).toContain('Doucement');
  expect(await aline('who_search', { query: 'titre' })).toHaveProperty('tracks');
  expect(await bruno('who_search', { query: 'encore' })).toHaveProperty('tracks');
  await jest.advanceTimersByTimeAsync(10_000);
  // Pendant l'attente demandée par Spotify, plus personne ne l'interroge ; le déjà trouvé reste servi
  search.mockResolvedValueOnce({ error: 'RATE_LIMITED', retryAfterMs: 20_000 });
  expect((await aline('who_search', { query: 'plus tard' })).error).toContain('débordé');
  const calls = search.mock.calls.length;
  await jest.advanceTimersByTimeAsync(19_000);
  expect((await bruno('who_search', { query: 'plus tard' })).error).toContain('débordé');
  expect(await bruno('who_search', { query: 'titre' })).toHaveProperty('tracks');
  expect(search).toHaveBeenCalledTimes(calls);
  await jest.advanceTimersByTimeAsync(1_000);
  const together = await Promise.all([aline, bruno].map(ask => ask('who_search', { query: 'ensemble' })));
  expect(together.map(({ tracks }) => tracks.length)).toEqual([3, 3]);
  expect(search).toHaveBeenCalledTimes(calls + 1);
  expect(await aline('who_search', { query: 'plus tard' })).toHaveProperty('tracks');
});

test('opens only a playlist found by a search, and lets players pick from it', async () => {
  await start();
  const [theme] = themesOf();
  const read = jest.spyOn(spotify, 'playlistTracks').mockResolvedValue({ tracks: [{ ...catalogue[0], id: 'dans-la-playlist' }] });
  expect(await aline('who_playlist', { playlistId: 'p1' })).toHaveProperty('error');
  expect(await aline('who_playlist', {})).toHaveProperty('error');
  jest.mocked(spotify.searchTracks).mockResolvedValueOnce({ tracks: [], more: false, playlist: { id: 'p1', name: 'Désigné coupable' }, playlistFirst: true });
  expect(await aline('who_search', { query: 'coupable' })).toMatchObject({ playlist: { id: 'p1' }, playlistFirst: true });
  expect(await aline('who_playlist', { playlistId: 'p1' })).toMatchObject({ tracks: [{ id: 'dans-la-playlist' }] });
  await bruno('who_playlist', { playlistId: 'p1' });
  expect(read).toHaveBeenCalledTimes(1);
  expect(await aline('who_pick', { theme, trackId: 'dans-la-playlist' })).toEqual({ success: true });

  jest.mocked(spotify.searchTracks).mockResolvedValueOnce({ tracks: [], more: false, playlist: { id: 'privée', name: 'Privée' } });
  await aline('who_search', { query: 'privée' });
  read.mockResolvedValue({ error: 'NO_ACTIVE_DEVICE' });
  for (const ask of [aline, bruno]) expect(await ask('who_playlist', { playlistId: 'privée' })).toMatchObject({ tracks: [] });
  expect(read).toHaveBeenCalledTimes(2);
});

test('chains tracks and rounds by itself, then announces the ranking', async () => {
  await admin('who_settings', { settings: { whoRounds: 2, whoNextSeconds: 10 } });
  await twoPicks();
  const revealNow = async (number: number) => {
    await admin('who_next', { phase: 'guessing', number });
    expect(last()).toMatchObject({ phase: 'revealed', totalMs: 10_000, remainingMs: 10_000, running: true });
  };
  await admin('who_next', { phase: 'picking', number: 0 });
  await revealNow(1);
  // La pause retient aussi la suite
  Room.get(roomCode).paused = true;
  await jest.advanceTimersByTimeAsync(60_000);
  expect(last()).toMatchObject({ phase: 'revealed', running: false });
  Room.get(roomCode).paused = false;
  await jest.advanceTimersByTimeAsync(11_000);
  expect(last()).toMatchObject({ phase: 'guessing', number: 2 });
  await revealNow(2);
  await jest.advanceTimersByTimeAsync(11_000);
  expect(last()).toMatchObject({ phase: 'picking', round: 2, rounds: 2, ready: [], running: true });
  await admin('who_settings', { settings: { whoRounds: 1 } });
  expect(Room.get(roomCode).options.whoRounds).toBe(2);
  expect(last()).toMatchObject({ phase: 'picking', round: 2, rounds: 2 });

  Room.get(roomCode).players['Chloé'].score = 5;
  const { themes } = last();
  await aline('who_search', { query: 'titre' });
  await aline('who_pick', { theme: themes[0], trackId: 'a' });
  await bruno('who_pick', { theme: themes[1], trackId: 'b' });
  await admin('who_next', { phase: 'picking', number: 0 });
  await revealNow(1);
  await admin('who_next', { phase: 'revealed', number: 1 });
  await revealNow(2);
  await jest.advanceTimersByTimeAsync(11_000);
  expect(last()).toMatchObject({ phase: 'finished', ranking: [{ pseudo: 'Chloé', score: 5 }, {}, {}] });
  await jest.advanceTimersByTimeAsync(60_000);
  expect(last().phase).toBe('finished');
  expect(play).toHaveBeenCalledTimes(4);

  await admin('who_settings', { settings: { whoRounds: 1 } });
  await admin('who_next', { phase: 'finished', number: 2 });
  expect(last()).toMatchObject({ phase: 'picking', round: 1, rounds: 1 });
});

test('starts the music by itself at the end of the minute', async () => {
  await twoPicks();
  await jest.advanceTimersByTimeAsync(58_000);
  expect(last().phase).toBe('picking');
  await jest.advanceTimersByTimeAsync(3_000);
  expect(last()).toMatchObject({ phase: 'guessing', number: 1, total: 2 });
});

test('starts the music as soon as every connected player is ready', async () => {
  await twoPicks();
  await jest.advanceTimersByTimeAsync(10_000);
  expect(last().phase).toBe('picking');
  // Chloé s'en va : on ne l'attend plus
  Room.get(roomCode).players['Chloé'].disconnected = true;
  await jest.advanceTimersByTimeAsync(200);
  expect(last()).toMatchObject({ phase: 'picking', expected: 2, remainingMs: 3_000 });
  await jest.advanceTimersByTimeAsync(4_000);
  expect(last().phase).toBe('guessing');
});

test('plays each track, keeps its author secret, then gives a point for each half', async () => {
  const themes = await twoPicks();
  expect(last()).toMatchObject({ phase: 'picking', ready: ['Aline', 'Bruno'] });
  // Personne n'apprend le contenu des choix, pas même l'admin
  expect(JSON.stringify(events)).not.toContain('Titre');

  await admin('who_next', { phase: 'picking', number: 0 });
  const playing = play.mock.calls[0][1] as string;
  const [author, theme] = playing === 'a' ? ['Aline', themes[0]] : ['Bruno', themes[1]];
  const [writer, other] = playing === 'a' ? [aline, bruno] : [bruno, aline];
  const otherName = playing === 'a' ? 'Bruno' : 'Aline';
  expect(last()).toMatchObject({ phase: 'guessing', number: 1, total: 2, running: false, track: { id: playing } });
  expect(last().answer).toBeUndefined();

  playback(playing);
  await jest.advanceTimersByTimeAsync(1_000);
  await writer('who_guess', { who: author, theme });
  await other('who_guess', { who: author });
  await chloe('who_guess', { who: otherName });
  await chloe('who_guess', { who: author, theme });
  expect(last()).toMatchObject({ answered: 3 });
  expect(last().results ?? last().answer).toBeUndefined();

  await jest.advanceTimersByTimeAsync(30_000);
  expect(last()).toMatchObject({ phase: 'revealed', answer: { who: author, theme } });
  // L'auteur répond pour donner le change, sans marquer
  expect([score(author), score(otherName), score('Chloé')]).toEqual([0, 1, 2]);
  expect(await chloe('who_guess', { who: author })).toHaveProperty('error');

  await admin('who_next', { phase: 'revealed', number: 1 });
  expect(play).toHaveBeenCalledTimes(2);
  expect(last()).toMatchObject({ phase: 'guessing', number: 2, answered: 0 });
  expect(await aline('who_guess', { who: author, roundId: last().id, number: 1 })).toHaveProperty('error');
  expect(await aline('who_guess', { theme: 'Pas dans cette manche', roundId: last().id, number: 2 })).toHaveProperty('error');
  expect(last().answered).toBe(0);
  // Un double appui sur « Suivant » ne révèle pas le nouveau morceau
  await admin('who_next', { phase: 'revealed', number: 1 });
  expect(last().phase).toBe('guessing');
  await admin('who_next', { phase: 'guessing', number: 2 });
  await admin('who_next', { phase: 'revealed', number: 2 });
  expect(last()).toMatchObject({ phase: 'picking', round: 2, ready: [], number: 0 });
  expect(last().themes.some((name: string) => themes.includes(name))).toBe(false);
  expect(spotify.pausePlayback).toHaveBeenCalled();
});

test('publishes the same six eligible authors to all 30 players, including the actual author', async () => {
  const extraPlayers = ['Éloïse-des-Très-Longs-Pseudos2', 'W'.repeat(30), ...Array.from({ length: 25 }, (_, index) => `Joueur ${index + 4}`)];
  const names = ['Aline', 'Bruno', 'Chloé', ...extraPlayers];
  const drafts = names.map((name, index) => ({ id: `m${index}`, title: `Morceau ${index}`, artist: 'Les Testeurs', durationMs: 200_000 }));
  for (const pseudo of extraPlayers) {
    Room.addPlayer(roomCode, pseudo, { pseudo, score: 0, isAdmin: false, buzzed: false, disconnected: false });
  }
  const players = [aline, bruno, chloe, ...extraPlayers.map(as)];
  jest.mocked(spotify.searchTracks).mockResolvedValueOnce({ tracks: drafts, more: false });
  await start();
  const [theme] = themesOf();
  await aline('who_search', { query: 'morceau' });
  for (const [index, player] of players.entries()) {
    expect(await player('who_pick', { theme, trackId: drafts[index].id })).toEqual({ success: true });
  }
  expect(last()).toMatchObject({ ready: expect.arrayContaining(names), expected: 30 });
  expect(last().candidates).toBeUndefined();

  await admin('who_next', { phase: 'picking', number: 0 });
  const author = names[drafts.findIndex(track => track.id === play.mock.calls[0][1])];
  const candidates: string[] = last().candidates;
  expect(candidates).toHaveLength(6);
  expect(new Set(candidates).size).toBe(6);
  expect(candidates).toContain(author);
  expect(candidates).toEqual([...candidates].sort((a, b) => a.localeCompare(b)));
  expect(last().answer).toBeUndefined();

  const absent = names.find(name => !candidates.includes(name));
  expect(await aline('who_guess', { who: absent })).toHaveProperty('error');
  expect(last().answered).toBe(0);
  for (const player of players) expect(await player('who_guess', { who: author, theme })).toEqual({ success: true });
  expect(last()).toMatchObject({ answered: 30, candidates, total: 30 });
  sendWhoRound({ id: extraPlayers[0], emit: (_: string, round: any) => {
    expect(round.candidates).toEqual(candidates);
    expect(round.answer).toBeUndefined();
  } } as unknown as Socket, roomCode);
  await admin('who_next', { phase: 'guessing', number: 1 });
  expect(last()).toMatchObject({ phase: 'revealed', answer: { who: author, theme } });
  expect(last().results).toHaveLength(29);
});

test('freezes the countdown while the game or the music is paused', async () => {
  await twoPicks();
  await admin('who_next', { phase: 'picking', number: 0 });
  playback(play.mock.calls[0][1]);
  await jest.advanceTimersByTimeAsync(5_000);
  Room.get(roomCode).paused = true;
  await jest.advanceTimersByTimeAsync(60_000);
  expect(last()).toMatchObject({ phase: 'guessing', running: false });
  Room.get(roomCode).paused = false;
  playback(play.mock.calls[0][1], false);
  await jest.advanceTimersByTimeAsync(60_000);
  expect(last()).toMatchObject({ phase: 'guessing', running: false });
});

test('refuses what players should not do', async () => {
  await start();
  const [theme] = themesOf();
  expect(await aline('who_pick', { theme, trackId: 'a' })).toHaveProperty('error');
  await aline('who_search', { query: 'titre' });
  expect(await aline('who_pick', { theme: 'Un thème inventé', trackId: 'a' })).toHaveProperty('error');
  await aline('who_pick', { theme, trackId: 'a' });
  expect(await bruno('who_pick', { theme, trackId: 'a' })).toHaveProperty('error');
  expect(await admin('who_pick', { theme, trackId: 'b' })).toHaveProperty('error');
  expect(await as('inconnu')('who_search', { query: 'titre' })).toHaveProperty('error');
  expect(await admin('who_next', { phase: 'picking', number: 0 })).toHaveProperty('error');
  expect(await aline('who_themes')).toHaveProperty('error');
  expect(play).not.toHaveBeenCalled();
});

test('keeps the picks when Spotify cannot play, so the admin can retry', async () => {
  await twoPicks();
  play.mockResolvedValueOnce({ success: false, error: 'NO_ACTIVE_DEVICE' });
  await admin('who_next', { phase: 'picking', number: 0 });
  expect(last()).toMatchObject({ phase: 'picking', ready: ['Aline', 'Bruno'], notice: expect.stringContaining('Aucun appareil actif') });
  expect(await admin('who_next', { phase: 'picking', number: 0 })).toEqual({ success: true });
  expect(last()).toMatchObject({ phase: 'guessing', notice: undefined });
});

test('starts at the chorus but leaves enough music to answer', async () => {
  const line = (s: number, text: string) => `[${String(Math.floor(s / 60)).padStart(2, '0')}:${s % 60}.00] ${text}`;
  const song = (at: number) => [line(10, 'Un premier couplet tranquille'), line(14, 'Qui raconte une petite histoire'),
    line(at, 'Voici le refrain du morceau'), line(at + 4, 'Que tout le monde chante ensemble'),
    line(at + 40, 'Voici le refrain du morceau'), line(at + 44, 'Que tout le monde chante ensemble'), line(at + 90, 'Et la fin arrive')].join('\n');
  // D'autres titres que les tests précédents : leurs paroles introuvables sont encore en cache
  jest.mocked(spotify.searchTracks).mockResolvedValue({ tracks: catalogue.map(track => ({ ...track, title: `Chanson ${track.id}` })), more: false });
  jest.mocked(globalThis.fetch).mockImplementation(async url => Response.json([{
    trackName: 'Chanson a', artistName: 'Artiste a', duration: 200, instrumental: false, plainLyrics: 'x', syncedLyrics: String(url).includes('Chanson+a') ? song(42) : null,
  }]));
  await twoPicks();
  await jest.advanceTimersByTimeAsync(0);
  await admin('who_next', { phase: 'picking', number: 0 });
  await admin('who_next', { phase: 'guessing', number: 1 });
  await admin('who_next', { phase: 'revealed', number: 1 });
  expect(Object.fromEntries(play.mock.calls.map(([, id, ms]) => [id, ms]))).toEqual({ a: 41_000, b: 0 });
});

test('gives a returning player their own choices back, and never anyone else’s', async () => {
  const themes = await twoPicks();
  const seen = (id: string) => {
    let round: any;
    sendWhoRound({ id, emit: (_: string, payload: any) => { round = payload; } } as unknown as Socket, roomCode);
    return round;
  };
  expect(seen('Aline').mine.pick).toEqual({ theme: themes[0], track: catalogue[0] });
  expect(JSON.stringify([seen('Chloé'), seen('admin')])).not.toContain('Titre');
});

test('hides the player’s current track from players and spectators', () => {
  publishMusicTrack(server, roomCode, { id: 'z', artist: 'Quelqu’un', title: 'Morceau' });
  expect(events.map(({ target }) => target)).toEqual(['admin']);
  expect(Room.getClientState(roomCode)).toMatchObject({ currentTrack: null, trackChangeDelayRemaining: 0 });
});
