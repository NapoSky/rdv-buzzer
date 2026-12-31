import type { Server, Socket } from 'socket.io';
import roomModule = require('../models/Room');
import logger = require('../utils/logger');
import spotify = require('./spotifyService');
import { publishMusicTrack, updateMusicPlayback } from './musicTrack';
import { followPlayback } from './lyricsGameService';
import { followYearRound } from './yearGameService';

export const youtubeProviderId = 'youtube';

const videoIdPattern = /^[\w-]{11}$/;
const playlistIdPattern = /^[\w-]{10,64}$/;

// The admin browser is the player; this only remembers which lookup is still current.
const latestRequests = new Map<string, number>();
let requestCounter = 0;
const playlistNames = new Map<string, string>();

interface OEmbed {
  title?: string;
  author_name?: string;
  thumbnail_url?: string;
}

async function fetchOEmbed(url: string): Promise<OEmbed | null> {
  try {
    const response = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, {
      signal: AbortSignal.timeout(3000),
    });
    return response.ok ? await response.json() as OEmbed : null;
  } catch (error) {
    logger.warn('YOUTUBE', 'Métadonnées YouTube indisponibles', { url, error: String(error) });
    return null;
  }
}

export function parseYouTubeTitle(rawTitle: string, rawAuthor: string) {
  const cleaned = rawTitle
    .replace(/\s*[([【][^)\]】]*\b(official|officiel(le)?|video|vidéo|audio|clip|lyrics?|paroles|visualizer|remaster(ed)?|4k|hd|mv)\b[^)\]】]*[)\]】]/gi, '')
    .trim() || rawTitle.trim();
  const author = rawAuthor.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/, '').trim();

  // "Artist - Topic" channels publish the bare song title, which may itself contain a dash.
  if (/-\s*Topic$/i.test(rawAuthor)) return { artist: author, title: cleaned };

  const parts = cleaned.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  return parts ? { artist: parts[1].trim(), title: parts[2].trim() } : { artist: author, title: cleaned };
}

function adminRoom(socket: Socket, roomCode: string) {
  const room = roomModule.Room.get(roomCode);
  return room && room.adminId === socket.id ? room : null;
}

function persist(roomCode: string) {
  roomModule.Room.persistToRedis(roomCode).catch(error => {
    logger.error('YOUTUBE', 'Erreur de persistence Redis', error);
  });
}

function start(socket: Socket, server: Server, data, reply) {
  const room = adminRoom(socket, data?.roomCode);
  if (!room) return reply({ error: 'Non autorisé' });
  const { roomCode } = data;
  if (spotify.isRoomConnected(roomCode)) return reply({ error: 'Déconnectez Spotify avant d\'utiliser YouTube' });

  if (room.options.musicProvider !== youtubeProviderId) {
    room.options.musicProvider = youtubeProviderId;
    room.options.spotifyEnabled = false;
    server.to(roomCode).emit('room_options_updated', room.options);
    if (room.currentTrack) publishMusicTrack(server, roomCode, null);
    persist(roomCode);
  }
  reply({ success: true });
}

async function changeTrack(socket: Socket, server: Server, data, reply) {
  const room = adminRoom(socket, data?.roomCode);
  if (!room || room.options.musicProvider !== youtubeProviderId) return reply({ error: 'Non autorisé' });

  const { roomCode, videoId, playlistId, position, total } = data;
  if (!videoIdPattern.test(videoId) || !playlistIdPattern.test(playlistId)
    || !Number.isInteger(position) || !Number.isInteger(total) || position < 1 || position > total) {
    return reply({ error: 'Piste invalide' });
  }

  const request = ++requestCounter;
  latestRequests.set(roomCode, request);
  // Resuming after a buzz reports the same track again: it must not reset the buzzers.
  if (room.currentTrack?.id === videoId && room.currentTrack.playlistInfo?.position === position) {
    return reply({ success: true });
  }
  // Blocks buzzes on the previous track while the metadata is loading.
  room.trackChangedAt = Date.now();

  const [video, playlist] = await Promise.all([
    fetchOEmbed(`https://www.youtube.com/watch?v=${videoId}`),
    playlistNames.has(playlistId) ? null : fetchOEmbed(`https://www.youtube.com/playlist?list=${playlistId}`),
  ]);
  if (playlist?.title) playlistNames.set(playlistId, playlist.title);
  if (latestRequests.get(roomCode) !== request || roomModule.Room.get(roomCode)?.options.musicProvider !== youtubeProviderId) {
    return reply({ success: true });
  }

  publishMusicTrack(server, roomCode, {
    id: videoId,
    ...(video?.title
      ? parseYouTubeTitle(video.title, video.author_name ?? '')
      : { artist: 'Artiste indisponible', title: 'Titre indisponible' }),
    artworkUrl: video?.thumbnail_url,
    playlistInfo: {
      id: playlistId,
      name: playlistNames.get(playlistId) ?? 'Playlist YouTube',
      // No playlist artwork: YouTube uses a video thumbnail, which can give an answer away.
      artworkUrl: null,
      position,
      total,
      remaining: total - position,
    },
  });
  reply({ success: true });
}

function reportPlayback(socket: Socket, server: Server, data, reply) {
  const room = adminRoom(socket, data?.roomCode);
  if (!room || room.options.musicProvider !== youtubeProviderId) return reply({ error: 'Non autorisé' });

  const { videoId, positionMs, durationMs, playing } = data;
  if (!videoIdPattern.test(videoId) || !(positionMs >= 0) || !(durationMs >= 0)) {
    return reply({ error: 'Position invalide' });
  }
  updateMusicPlayback(server, room, { trackId: videoId, positionMs, durationMs, playing: playing === true, at: Date.now() });
  void followPlayback(server, data.roomCode);
  void followYearRound(server, data.roomCode);
  reply({ success: true });
}

function stop(socket: Socket, server: Server, data, reply) {
  const room = adminRoom(socket, data?.roomCode);
  if (!room) return reply({ error: 'Non autorisé' });
  const { roomCode } = data;

  if (room.options.musicProvider === youtubeProviderId) {
    latestRequests.delete(roomCode);
    publishMusicTrack(server, roomCode, null);
    room.options.musicProvider = null;
    server.to(roomCode).emit('room_options_updated', room.options);
    persist(roomCode);
  }
  reply({ success: true });
}

export function attachYouTubeHandlers(socket: Socket, server: Server) {
  const handlers = { youtube_start: start, youtube_track: changeTrack, youtube_playback: reportPlayback, youtube_stop: stop };
  for (const [event, handler] of Object.entries(handlers)) {
    socket.on(event, async (data, callback) => {
      const reply = typeof callback === 'function' ? callback : () => {};
      try {
        await handler(socket, server, data, reply);
      } catch (error) {
        logger.error('YOUTUBE', `Erreur lors de ${event}`, error);
        reply({ error: 'Erreur interne' });
      }
    });
  }
}

export const youtubeProvider = {
  isConnected: (roomCode: string) => roomModule.Room.get(roomCode)?.options.musicProvider === youtubeProviderId,
  startMonitoring: () => {},
  stopMonitoring: (roomCode: string) => { latestRequests.delete(roomCode); },
  attachSocketHandlers: attachYouTubeHandlers,
};
