import { roomMusicProviderId } from '../types/music';
import { currentPlayback, publishMusicTrack, updateMusicPlayback } from './musicTrack';
import { followPlayback } from './lyricsGameService';
import { followYearRound } from './yearGameService';
import type { FoundTrack, PlaylistInfo, Track, TrackSearch } from '../types/game';
import SpotifyWebApi = require('spotify-web-api-node');
import spotifyConfig = require('../config/spotify');
import logger = require('../utils/logger');
import modelsRoomModule = require('../models/Room');
const { Room } = modelsRoomModule; // Importer Room pour accéder à l'état
import spotifyRecovery = require('../middlewares/spotifyRecovery'); // NOUVEAU: Middleware de récupération

// Stockage des tokens par salle (en mémoire) - existant
const roomTokens = {};

// NOUVEAU : Cache des informations de playlist par salle
// TODO FUTUR : Implémenter une vérification périodique pour détecter les modifications de playlist
const playlistCache = {}; // { roomCode: { id, name, total, tracks: [...] } }

// Dead queue : Playlists inaccessibles par room (ne plus essayer de les récupérer)
const playlistDeadQueue = {}; // { roomCode: Set<playlistId> }

// Initialiser l'API Spotify avec le token de la salle - existant
const initSpotifyApiForRoom = async (roomCode) => {
  if (!roomTokens[roomCode]) {
    return null; // Retourner null si pas de token
  }

  // Vérifier et rafraîchir le token si nécessaire AVANT de créer l'API
  const tokenValid = await ensureValidToken(roomCode);
  if (!tokenValid) {
    logger.warn('SPOTIFY', `Impossible de s'assurer de la validité du token pour ${roomCode}`);
    return null;
  }

  const spotifyApi = spotifyConfig.createApi(); // Utilise la config pour créer une instance
  spotifyApi.setAccessToken(roomTokens[roomCode].accessToken);
  spotifyApi.setRefreshToken(roomTokens[roomCode].refreshToken);
  return spotifyApi;
};

function syncPlaybackCommand(roomCode: string, track: Track | null, playing: boolean) {
  const room = Room.get(roomCode);
  if (!room || room.currentTrack !== track) return;
  const playback = currentPlayback(room);
  if (!playback || playback.playing === playing) return;

  const io = (require('../socket/index') as typeof import('../socket/index')).getIO();
  updateMusicPlayback(io, room, {
    ...playback,
    trackId: room.playback.trackId,
    positionMs: Math.min(playback.positionMs, playback.durationMs),
    playing,
    at: Date.now(),
  });
}

// Pause de la lecture
const pausePlayback = async (roomCode) => {
  const spotifyApi = await initSpotifyApiForRoom(roomCode);
  if (!spotifyApi) {
    return { success: false, error: 'NOT_AUTHENTICATED' };
  }
  
  try {
    const track = Room.get(roomCode)?.currentTrack;
    await spotifyApi.pause();
    syncPlaybackCommand(roomCode, track, false);
    return { success: true };
  } catch (error) {
    logger.error('SPOTIFY', 'Erreur lors de la mise en pause Spotify', error);
    
    if (error.statusCode === 403) {
      return { success: true, warning: 'NON_PREMIUM_USER', message: 'Compte non-premium, fonctionnalités limitées.' };
    } else if (error.statusCode === 404) {
      return { success: false, error: 'NO_ACTIVE_DEVICE', message: 'Aucun appareil actif trouvé.' };
    }
    
    return { success: false, error: error.message || 'Erreur Spotify inconnue' };
  }
};

// Reprise de la lecture
const resumePlayback = async (roomCode) => {
  const spotifyApi = await initSpotifyApiForRoom(roomCode);
  if (!spotifyApi) {
    return { success: false, error: 'NOT_AUTHENTICATED' };
  }
  
  try {
    // Petit délai pour éviter les problèmes de timing
    await new Promise(resolve => setTimeout(resolve, 300));
    
    const track = Room.get(roomCode)?.currentTrack;
    await spotifyApi.play();
    syncPlaybackCommand(roomCode, track, true);
    return { success: true };
  } catch (error) {
    logger.error('SPOTIFY', 'Erreur lors de la reprise de lecture Spotify', error);
    
    if (error.statusCode === 403) {
      return { success: true, error: 'NON_PREMIUM_USER', message: 'Compte non-premium, fonctionnalités limitées' };
    } else if (error.statusCode === 404) {
      return { success: false, error: 'NO_ACTIVE_DEVICE', message: 'Aucun appareil actif' };
    }
    
    return { success: false, error: error.message || 'Erreur Spotify inconnue' };
  }
};

// Changement de piste ou de position : le polling détecte ensuite le résultat et le publie
const sendCommand = async (
  roomCode,
  command: (api: SpotifyWebApi) => Promise<unknown>,
  { reportRateLimit = false } = {},
) => {
  const spotifyApi = await initSpotifyApiForRoom(roomCode);
  if (!spotifyApi) {
    return { success: false, error: 'NOT_AUTHENTICATED' };
  }

  try {
    await command(spotifyApi);
    return { success: true };
  } catch (error) {
    logger.error('SPOTIFY', 'Commande Spotify en échec', error);

    if (error.statusCode === 403) {
      return { success: false, error: 'FORBIDDEN', message: 'Spotify refuse cette commande.' };
    } else if (reportRateLimit && error.statusCode === 429) {
      return { success: false, error: 'RATE_LIMITED', message: 'Spotify est débordé, réessaie dans quelques secondes.', retryAfterMs: Number(error.headers?.['retry-after']) * 1000 || undefined };
    } else if (error.statusCode === 404) {
      return { success: false, error: 'NO_ACTIVE_DEVICE', message: 'Aucun appareil actif trouvé.' };
    }

    return { success: false, error: error.message || 'Erreur Spotify inconnue' };
  }
};

const mutedVolumes = new Map<string, { volume: number; timer: ReturnType<typeof setTimeout> }>();
// La page de l'admin peut disparaître pendant le silence : le volume revient quand même
const MUTE_LIMIT_MS = 15_000;

const mute = (roomCode) => sendCommand(roomCode, async api => {
  if (!mutedVolumes.has(roomCode)) {
    const device = (await api.getMyCurrentPlaybackState()).body?.device as { supports_volume?: boolean; volume_percent?: number };
    // iPhone, iPad et certaines enceintes ne laissent pas régler leur volume
    if (!device?.supports_volume) throw new Error('Volume non réglable sur cet appareil');
    mutedVolumes.set(roomCode, { volume: device.volume_percent, timer: setTimeout(() => void unmute(roomCode), MUTE_LIMIT_MS).unref() });
  }
  await api.setVolume(0);
});

const unmute = async (roomCode) => {
  const muted = mutedVolumes.get(roomCode);
  if (!muted) return { success: true };
  clearTimeout(muted.timer);
  mutedVolumes.delete(roomCode);
  return sendCommand(roomCode, api => api.setVolume(muted.volume));
};

const skipToNext = (roomCode) => sendCommand(roomCode, api => api.skipToNext());
const skipToPrevious = (roomCode) => sendCommand(roomCode, api => api.skipToPrevious());
const playTrack = (roomCode, trackId: string, positionMs: number) =>
  sendCommand(roomCode, api => api.play({ uris: [`spotify:track:${trackId}`], position_ms: positionMs }), { reportRateLimit: true });

// Le maximum accepté par Spotify pour une application personnelle
const SEARCH_LIMIT = 10;

const foundTrack = ({ id, name, artists, album, duration_ms }: SpotifyApi.TrackObjectFull): FoundTrack => ({
  id, title: name, artist: artists.map(({ name }) => name).join(', '), durationMs: duration_ms,
  // Les images vont de la plus grande à la plus petite
  artworkUrl: album.images?.[1]?.url ?? album.images?.[0]?.url,
});

interface SearchFailure { error: string; retryAfterMs?: number }
const failure = ({ error, retryAfterMs }: { error?: string; retryAfterMs?: number }): SearchFailure => ({ error, ...(retryAfterMs && { retryAfterMs }) });

/** Recherche dans le catalogue avec le compte de l'admin : les joueurs n'ont besoin d'aucun compte. */
const searchTracks = async (roomCode: string, query: string, offset = 0): Promise<TrackSearch | SearchFailure> => {
  const found: TrackSearch = { tracks: [], more: false };
  const result = await sendCommand(roomCode, async api => {
    // Les playlists viennent dans la même requête ; `best_match` est absent des types de la bibliothèque
    const options = { limit: SEARCH_LIMIT, offset, ...(offset === 0 && { best_match: true }) };
    const { body } = await api.search(query, offset === 0 ? ['track', 'playlist'] : ['track'], options);
    const items = body.tracks?.items ?? [];
    found.more = items.length === SEARCH_LIMIT;
    found.tracks = items.filter(track => track && track.is_playable !== false).map(foundTrack);
    // Spotify refuse de donner le contenu de ses propres playlists
    const playlist = body.playlists?.items.find(item => item && item.owner?.id !== 'spotify');
    if (!playlist) return;
    found.playlist = { id: playlist.id, name: playlist.name };
    found.playlistFirst = (body as { best_match?: { items?: { type?: string }[] } }).best_match?.items?.[0]?.type === 'playlist';
  }, { reportRateLimit: true });
  return result.success ? found : failure(result);
};

const PLAYLIST_TRACKS = 8;
/** Les premiers titres d'une playlist publique. */
const playlistTracks = async (roomCode: string, playlistId: string): Promise<{ tracks: FoundTrack[] } | SearchFailure> => {
  let tracks: FoundTrack[] = [];
  const result = await sendCommand(roomCode, async api => {
    // La bibliothèque appelle encore `/tracks`, que Spotify a supprimé. Un peu de marge : podcasts et titres retirés sont écartés
    const response = await fetch(`https://api.spotify.com/v1/playlists/${encodeURIComponent(playlistId)}/items?limit=20`, {
      headers: { Authorization: `Bearer ${api.getAccessToken()}` },
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw Object.assign(new Error(`Playlist illisible (${response.status})`), { statusCode: response.status, headers: { 'retry-after': response.headers.get('retry-after') } });
    const { items = [] } = await response.json() as { items?: { item?: SpotifyApi.TrackObjectFull; track?: SpotifyApi.TrackObjectFull }[] };
    tracks = items.map(entry => entry?.item ?? entry?.track)
      .filter(track => track?.id && track.type === 'track' && !track.is_local && track.is_playable !== false)
      .slice(0, PLAYLIST_TRACKS).map(foundTrack);
  }, { reportRateLimit: true });
  return result.success ? { tracks } : failure(result);
};
const seekPlayback = (roomCode, positionMs: number) => sendCommand(roomCode, api => api.seek(positionMs));

// Générer l'URL d'authentification
const getAuthorizationUrl = (roomCode) => {
  const scopes = [
    'user-read-playback-state',
    'user-modify-playback-state',
    'user-read-currently-playing',
    'app-remote-control'
  ];
  
  const spotifyApi = spotifyConfig.createApi();
  // Ajouter show_dialog: true pour forcer la sélection du compte
  return spotifyApi.createAuthorizeURL(scopes, roomCode, true);
};

// Stocker les tokens pour une salle
const storeTokenForRoom = async (roomCode, { accessToken, refreshToken, expiresIn = 3600 }) => { // Rendre async
  // Stocker avec expiration
  roomTokens[roomCode] = { 
    accessToken, 
    refreshToken,
    expiresAt: Date.now() + (expiresIn * 1000) // Ajouter l'expiration dès le stockage initial
  };
  return true;
};

// Vérifier si une salle est connectée à Spotify
const isRoomConnected = (roomCode) => {
  return !!roomTokens[roomCode];
};

/**
 * Récupère les détails d'une playlist Spotify et les met en cache
 * @param {string} roomCode - Code de la salle
 * @param {string} playlistId - ID de la playlist Spotify
 * @returns {Promise<object|null>} Informations de la playlist ou null
 */
async function getPlaylistDetails(roomCode, playlistId) {
    // Initialiser la dead queue pour cette room si nécessaire
    if (!playlistDeadQueue[roomCode]) {
        playlistDeadQueue[roomCode] = new Set();
    }

    // Vérifier si la playlist est dans la dead queue (inaccessible)
    if (playlistDeadQueue[roomCode].has(playlistId)) {
        // Ne plus essayer, ne plus logger : skip silencieux
        return null;
    }

    const spotifyApi = await initSpotifyApiForRoom(roomCode);
    if (!spotifyApi) return null;

    try {
        const playlistData = await spotifyApi.getPlaylist(playlistId);
        const playlist = {
            id: playlistId,
            name: playlistData.body.name,
            artworkUrl: playlistData.body.images?.[0]?.url || null, // AJOUT : Artwork de la playlist
            total: playlistData.body.tracks.total,
            tracks: playlistData.body.tracks.items.map((item, index) => ({
                id: item.track.id,
                position: index + 1, // Position 1-based
                name: item.track.name,
                artist: item.track.artists.map(a => a.name).join(', ')
            }))
        };

        // Mise en cache
        playlistCache[roomCode] = playlist;
        logger.info('SPOTIFY_PLAYLIST', `Playlist "${playlist.name}" mise en cache pour ${roomCode}`, {
            total: playlist.total,
            playlistId,
            hasArtwork: !!playlist.artworkUrl // DEBUG: Vérifier si l'artwork est présent
        });

        return playlist;
    } catch (error) {
        // Log l'erreur UNE SEULE FOIS puis mettre en dead queue
        logger.warn('SPOTIFY_PLAYLIST', `Playlist ${playlistId} inaccessible pour ${roomCode} (mise en dead queue)`, {
            error: error.message || error.toString()
        });
        
        // Ajouter à la dead queue pour ne plus réessayer
        playlistDeadQueue[roomCode].add(playlistId);
        
        return null;
    }
}

/**
 * Calcule la position d'une piste dans une playlist
 * @param {string} trackId - ID de la piste
 * @param {object} playlist - Objet playlist du cache
 * @returns {object|null} { position, total } ou null si non trouvé
 */
function calculateTrackPosition(trackId, playlist) {
    if (!playlist || !trackId) return null;

    const track = playlist.tracks.find(t => t.id === trackId);
    if (!track) return null;

    return {
        position: track.position,
        total: playlist.total,
        playlistName: playlist.name
    };
}

/**
 * Extrait l'ID de playlist depuis l'URI du contexte Spotify
 * @param {string} contextUri - URI du contexte (ex: "spotify:playlist:37i9dQZF1DX0XUsuxWHRQd")
 * @returns {string|null} ID de la playlist ou null
 */
function extractPlaylistId(contextUri) {
    if (!contextUri || !contextUri.startsWith('spotify:playlist:')) {
        return null;
    }
    return contextUri.split(':')[2];
}

/**
 * La position renvoyée date du moment où Spotify a lu son état, pas de celui où la réponse arrive :
 * on la place au milieu de l'aller-retour, sinon les paroles prennent du retard.
 */
async function readPlaybackState(spotifyApi) {
    const sentAt = Date.now();
    const data: Awaited<ReturnType<typeof spotifyApi.getMyCurrentPlaybackState>> = await spotifyApi.getMyCurrentPlaybackState();
    return { data, measuredAt: Math.round((sentAt + Date.now()) / 2) };
}

/**
 * Récupère l'état de lecture actuel pour l'admin de la salle, y compris la piste chargée (même si en pause).
 * ENRICHI : Détecte et gère les informations de playlist
 * @param {string} roomCode
 * @returns {object | null} L'objet playback state enrichi avec les infos de playlist
 */
async function getCurrentPlayback(roomCode) {
    let spotifyApi = await initSpotifyApiForRoom(roomCode);
    if (!spotifyApi) return null;

    try {
        // Utiliser getMyCurrentPlaybackState pour obtenir l'état, même si en pause
        const { data, measuredAt } = await readPlaybackState(spotifyApi);

        // Vérifier si un 'item' (piste) est présent dans la réponse.
        if (data.body && data.body.item) {
            // S'assurer que 'item' est bien une piste
            if (data.body.currently_playing_type === 'track' || !data.body.currently_playing_type) {
                
                // NOUVEAU : Enrichir avec les informations de playlist
                const enrichedPlayback: typeof data.body & { playlistInfo?: PlaylistInfo; measuredAt: number } = { ...data.body, measuredAt };
                
                // Vérifier si on joue depuis une playlist
                const contextUri = data.body.context?.uri;
                const playlistId = extractPlaylistId(contextUri);
                
                if (playlistId) {
                    // Initialiser la dead queue pour cette room si nécessaire
                    if (!playlistDeadQueue[roomCode]) {
                        playlistDeadQueue[roomCode] = new Set();
                    }
                    
                    // Vérifier si la playlist est dans la dead queue AVANT tout
                    if (playlistDeadQueue[roomCode].has(playlistId)) {
                        // Skip silencieux : playlist déjà connue comme inaccessible
                        // Ne pas logger, ne pas essayer de récupérer
                    } else {
                        // Vérifier le cache
                        let playlist = playlistCache[roomCode];
                        
                        // Si pas en cache OU playlist différente, récupérer les détails
                        if (!playlist || playlist.id !== playlistId) {
                            logger.info('SPOTIFY_PLAYLIST', `Nouvelle playlist détectée pour ${roomCode}`, { playlistId });
                            playlist = await getPlaylistDetails(roomCode, playlistId);
                            
                            // DEBUG: Log seulement quand une NOUVELLE playlist est chargée avec succès
                            if (playlist) {
                                logger.info('SPOTIFY_PLAYLIST_INFO', `PlaylistInfo créé pour ${roomCode}`, {
                                    playlistId: playlist.id,
                                    hasArtwork: !!playlist.artworkUrl,
                                    artworkUrl: playlist.artworkUrl
                                });
                            }
                        }
                        
                        // Calculer la position dans la playlist (seulement si playlist valide)
                        if (playlist) {
                            const positionInfo = calculateTrackPosition(data.body.item.id, playlist);
                            if (positionInfo) {
                                enrichedPlayback.playlistInfo = {
                                    id: playlist.id,
                                    name: playlist.name,
                                    artworkUrl: playlist.artworkUrl || null, // AJOUT : Artwork de la playlist
                                    position: positionInfo.position,
                                    total: positionInfo.total,
                                    remaining: positionInfo.total - positionInfo.position
                                };
                            }
                        }
                    }
                } else {
                    // Pas de playlist, effacer le cache si nécessaire
                    if (playlistCache[roomCode]) {
                        logger.info('SPOTIFY_PLAYLIST', `Sortie de playlist détectée pour ${roomCode}`);
                        delete playlistCache[roomCode];
                    }
                }
                
                return enrichedPlayback;
            } else {
                logger.info('SPOTIFY', `Élément en cours (${data.body.currently_playing_type}) ignoré pour ${roomCode}`);
                return null;
            }
        }
        return null;

    } catch (error) {
        if (error.statusCode === 401) {
            logger.warn('SPOTIFY', `Token expiré pour ${roomCode}, tentative de rafraîchissement.`);
            const refreshed = await refreshAccessTokenIfNeeded(roomCode);
            if (refreshed) {
                spotifyApi = await initSpotifyApiForRoom(roomCode);
                if (!spotifyApi) return null;
                try {
                    // Réessayer après refresh - même logique enrichie
                    const { data, measuredAt } = await readPlaybackState(spotifyApi);
                    if (data.body && data.body.item) {
                        if (data.body.currently_playing_type === 'track' || !data.body.currently_playing_type) {
                            // Répéter la logique d'enrichissement (à factoriser si nécessaire)
                            const enrichedPlayback: typeof data.body & { playlistInfo?: PlaylistInfo; measuredAt: number } = { ...data.body, measuredAt };
                            const contextUri = data.body.context?.uri;
                            const playlistId = extractPlaylistId(contextUri);
                            
                            if (playlistId) {
                                // Initialiser la dead queue pour cette room si nécessaire
                                if (!playlistDeadQueue[roomCode]) {
                                    playlistDeadQueue[roomCode] = new Set();
                                }
                                
                                // Vérifier si la playlist est dans la dead queue
                                if (!playlistDeadQueue[roomCode].has(playlistId)) {
                                    let playlist = playlistCache[roomCode];
                                    if (!playlist || playlist.id !== playlistId) {
                                        playlist = await getPlaylistDetails(roomCode, playlistId);
                                    }
                                    
                                    if (playlist) {
                                        const positionInfo = calculateTrackPosition(data.body.item.id, playlist);
                                        if (positionInfo) {
                                            enrichedPlayback.playlistInfo = {
                                                id: playlist.id,
                                                name: playlist.name,
                                                artworkUrl: playlist.artworkUrl || null, // AJOUT : Artwork de la playlist
                                                position: positionInfo.position,
                                                total: positionInfo.total,
                                                remaining: positionInfo.total - positionInfo.position
                                            };
                                        }
                                    }
                                }
                            }
                            
                            return enrichedPlayback;
                        }
                        return null;
                    }
                    return null;
                } catch (retryError) {
                    logger.error('SPOTIFY', `Erreur API Spotify même après refresh pour ${roomCode}`, retryError);
                    return null;
                }
            } else {
                logger.error('SPOTIFY', `Échec du refresh token pour ${roomCode}`);
                return null;
            }
        } else {
            logger.error('SPOTIFY', `Erreur API Spotify inattendue pour ${roomCode}`, error);
            return null;
        }
    }
}

// Méthode pour supprimer les tokens d'une salle
function removeTokenForRoom(roomCode) { // Existant, modifier
  let removed = false;
  if (roomTokens[roomCode]) {
    delete roomTokens[roomCode];
    removed = true;
  }
  // NOUVEAU : Nettoyer le cache de playlist
  clearPlaylistCache(roomCode);
  if (removed) {
      stopSpotifyPolling(roomCode); // Arrêter le polling si on déconnecte Spotify
  }
  return removed;
}

// NOUVEAU : Fonction de nettoyage du cache (à appeler lors de la déconnexion)
function clearPlaylistCache(roomCode) {
    if (playlistCache[roomCode]) {
        const playlistId = playlistCache[roomCode].id;
        delete playlistCache[roomCode];
        logger.info('SPOTIFY_PLAYLIST', `Cache playlist effacé pour ${roomCode}`, { playlistId });
    }
    
    // Nettoyer la dead queue de cette room
    if (playlistDeadQueue[roomCode]) {
        const deadCount = playlistDeadQueue[roomCode].size;
        delete playlistDeadQueue[roomCode];
        if (deadCount > 0) {
            logger.info('SPOTIFY_PLAYLIST', `Dead queue purgée pour ${roomCode}`, { deadPlaylistsCount: deadCount });
        }
    }
}

// Récupérer les appareils disponibles
const getAvailableDevices = async (roomCode) => {
  const spotifyApi = await initSpotifyApiForRoom(roomCode);
  if (!spotifyApi) {
    return { success: false, error: 'NOT_AUTHENTICATED' };
  }
  
  try {
    const response = await spotifyApi.getMyDevices();
    return { 
      success: true, 
      devices: response.body.devices 
    };
  } catch (error) {
    logger.error('SPOTIFY', 'Erreur lors de la récupération des appareils', error);
    return { success: false, error: error.message || 'Erreur Spotify inconnue' };
  }
};

/**
 * Rafraîchit le token d'accès si nécessaire.
 * @param {string} roomCode
 * @returns {boolean} true si le refresh a réussi ou n'était pas nécessaire, false sinon.
 */
async function refreshAccessTokenIfNeeded(roomCode) {
    // Ne pas utiliser initSpotifyApiForRoom ici car ça créerait une récursion infinie
    // On crée l'API directement avec les tokens existants
    if (!roomTokens[roomCode]?.refreshToken) {
        logger.warn('SPOTIFY_REFRESH', `Pas de refresh token pour ${roomCode}`);
        return false;
    }

    const spotifyApi = spotifyConfig.createApi();
    spotifyApi.setAccessToken(roomTokens[roomCode].accessToken);
    spotifyApi.setRefreshToken(roomTokens[roomCode].refreshToken);

    try {
        logger.info('SPOTIFY_REFRESH', `Tentative de rafraîchissement du token pour ${roomCode}`);
        const data = await spotifyApi.refreshAccessToken();
        const newAccessToken = data.body['access_token'];
        const newRefreshToken = data.body['refresh_token'] || roomTokens[roomCode].refreshToken; // Garde l'ancien si pas de nouveau
        
        // Mettre à jour l'API Spotify
        spotifyApi.setAccessToken(newAccessToken);
        if (newRefreshToken !== roomTokens[roomCode].refreshToken) {
            spotifyApi.setRefreshToken(newRefreshToken);
        }
        
        // Mettre à jour le token stocké avec expiration
        roomTokens[roomCode] = {
            accessToken: newAccessToken,
            refreshToken: newRefreshToken,
            expiresAt: Date.now() + ((data.body['expires_in'] || 3600) * 1000)
        };
        
        logger.info('SPOTIFY_REFRESH', `Token rafraîchi avec succès pour ${roomCode}`);
        return true;
    } catch (error) {
        logger.error('SPOTIFY', `Échec du refresh token pour ${roomCode}`, error);
        
        // NOUVEAU: Enregistrer l'échec dans le middleware de récupération
        spotifyRecovery.recordFailure(roomCode, 'token_refresh_failed');
        
        // Notifier les clients de l'échec
        try {
            const io = require('../socket/index').getIO();
            if (io) {
                // Envoyer un état Spotify déconnecté
                io.to(roomCode).emit('spotify_connected', { 
                    connected: false, 
                    error: 'refresh_failed',
                    message: 'Token Spotify expiré. Veuillez vous reconnecter.' 
                });
                
                // Envoyer un événement track_changed avec null pour nettoyer l'interface
                io.to(roomCode).emit('spotify_track_changed', {
                    roomCode,
                    track: null,
                    newTrack: null
                });
            }
        } catch (ioError) {
             logger.error('SPOTIFY_REFRESH', `Erreur lors de l'émission des événements de déconnexion`, ioError);
        }
        return false;
    }
}

// Vérifier et rafraîchir le token si proche de l'expiration (avant qu'il expire)
const ensureValidToken = async (roomCode) => {
  if (!roomTokens[roomCode]) {
    return false;
  }
  
  const tokenData = roomTokens[roomCode];
  const now = Date.now();
  const timeUntilExpiry = tokenData.expiresAt - now;
  
  // Rafraîchir si le token expire dans moins de 5 minutes (300 000 ms)
  if (timeUntilExpiry < 300000) {
    logger.info('SPOTIFY_REFRESH', `Token expire bientôt pour ${roomCode}, rafraîchissement préventif`);
    return await refreshAccessTokenIfNeeded(roomCode);
  }
  
  return true; // Token encore valide
};

/**
 * Vérifie si la piste Spotify a changé et notifie les clients.
 * @param {string} roomCode
 */
async function checkAndNotifyTrackChange(roomCode) {

    let io; // Déclarer io ici
    try { // <--- ENCADRER TOUT LE CORPS DE LA FONCTION ---

        const room = Room.get(roomCode);
        io = require('../socket/index').getIO(); // <-- MODIFIÉ: Appel direct

        // --- Vérifications initiales ---
        if (!io) {
             logger.error('SPOTIFY_POLL_FAIL', `require('../socket/index').getIO() a retourné null/undefined pour ${roomCode}. Arrêt de la vérification.`);
             stopSpotifyPolling(roomCode); // Arrêter le polling pour cette salle si io est invalide
             return;
        }
        if (!room) {
             logger.warn('SPOTIFY_POLL_FAIL', `Room.get a retourné null/undefined pour ${roomCode}. Arrêt de la vérification.`);
             stopSpotifyPolling(roomCode); // La salle n'existe plus
             return;
        }

        const connectedCheck = isRoomConnected(roomCode);
        // Vérifier les conditions après s'être assuré que room et io sont valides
        if (roomMusicProviderId(room.options) !== 'spotify' || !connectedCheck) {
            logger.warn('SPOTIFY_POLL_CHECK', `Conditions non remplies dans checkAndNotify pour ${roomCode}`, {
                roomExists: true, // On sait que la room existe
                spotifyEnabled: room.options?.spotifyEnabled,
                isConnected: connectedCheck
            });
            if (!connectedCheck) { // Arrêter seulement si la connexion Spotify est perdue
                 logger.warn('SPOTIFY_POLL_CHECK', `Appel à stopSpotifyPolling depuis checkAndNotify pour ${roomCode} car connexion invalide.`);
                stopSpotifyPolling(roomCode);
            }
            return; // Sortir si les conditions ne sont pas remplies
        }

        // --- Logique principale ---
        const currentPlayback = await getCurrentPlayback(roomCode); // Maintenant enrichi !
        // Une réponse en vol peut précéder une pause ou reprise déjà confirmée.
        if (room.playback && currentPlayback?.item?.id === room.playback.trackId && currentPlayback.measuredAt < room.playback.at) return;
        // Synchronise le bouton lecture/pause de la console admin
        if (room.adminId) {
            io.to(room.adminId).emit('spotify_status', { action: currentPlayback?.is_playing ? 'playing' : 'paused' });
        }
        const newTrack = currentPlayback?.item ? {
            id: currentPlayback.item.id,
            artist: (currentPlayback.item as SpotifyApi.TrackObjectFull).artists.map(a => a.name).join(', '),
            title: currentPlayback.item.name,
            artworkUrl: (currentPlayback.item as SpotifyApi.TrackObjectFull).album.images?.[0]?.url,
            releaseYear: Number((currentPlayback.item as SpotifyApi.TrackObjectFull).album.release_date?.slice(0, 4)) || undefined,
            // NOUVEAU : Ajouter les infos de playlist si disponibles
            playlistInfo: currentPlayback.playlistInfo || null
        } : null;

        if (newTrack) {
            updateMusicPlayback(io, room, {
                trackId: newTrack.id,
                positionMs: currentPlayback.progress_ms ?? 0,
                durationMs: currentPlayback.item.duration_ms,
                playing: currentPlayback.is_playing,
                at: currentPlayback.measuredAt
            });
        }

        const trackIdChanged = newTrack?.id !== room.currentTrack?.id;

        if (trackIdChanged) {
            // Log du changement de musique détecté
            logger.info('SPOTIFY_TRACK_CHANGE', `🎵 Changement de musique détecté pour ${roomCode}`, {
                previousTrack: room.currentTrack ? `${room.currentTrack.artist} - ${room.currentTrack.title}` : 'Aucune',
                newTrack: newTrack ? `${newTrack.artist} - ${newTrack.title}` : 'Aucune',
                trackId: newTrack?.id,
                hasPlaylist: !!newTrack?.playlistInfo,
                playlistPosition: newTrack?.playlistInfo ? `${newTrack.playlistInfo.position}/${newTrack.playlistInfo.total}` : 'N/A'
            });
            
            try {
                publishMusicTrack(io, roomCode, newTrack, 'spotify_track_changed');

                // NOUVEAU: Marquer le succès de récupération si applicable
                if (spotifyRecovery.isInFailureState(roomCode)) {
                    spotifyRecovery.markRecoverySuccess(roomCode);
                }
                
            } catch (emitError) {
                logger.error('SPOTIFY_EMIT', `Erreur lors de l'émission pour ${roomCode}`, emitError);
                spotifyRecovery.recordFailure(roomCode, 'emit_failed');
            }
        } else {
             // logger.info('SPOTIFY_POLL_INFO', `Aucun changement d'ID de piste détecté pour ${roomCode}.`);
        }
        void followPlayback(io, roomCode);
        void followYearRound(io, roomCode);

    } catch (error) { // <--- Bloc catch pour toute erreur dans la fonction ---
        // S'assurer que io est défini avant de l'utiliser dans le catch (peu probable mais par sécurité)
        if (error instanceof TypeError && error.message.includes('getIO is not a function')) {
             logger.error('SPOTIFY_POLL_GLOBAL_ERROR', `Erreur getIO persistante dans checkAndNotify pour ${roomCode}`, { message: error.message, stack: error.stack });
             // Arrêter le polling si l'erreur persiste même avec require direct
             stopSpotifyPolling(roomCode);
        } else {
            logger.error('SPOTIFY_POLL_GLOBAL_ERROR', `Erreur globale dans checkAndNotifyTrackChange pour ${roomCode}`, { message: error.message, stack: error.stack });
        }
        // Optionnel: arrêter le polling pour cette salle si une erreur inattendue survient
        // stopSpotifyPolling(roomCode);
    }
}

// --- Mécanisme de Polling ---
const activeSpotifyRooms = new Set();
let pollingIntervalId = null;
const POLLING_INTERVAL_MS = 1500; // Vérifier toutes les 2,5 secondes (ajuster)

function startSpotifyPolling(roomCode) {
    const room = Room.get(roomCode);

    if (!room || roomMusicProviderId(room.options) !== 'spotify' || !isRoomConnected(roomCode)) {
        logger.warn('SPOTIFY_POLL', `Ne démarre pas le polling pour ${roomCode} (conditions non remplies)`);
        return;
    }
    if (activeSpotifyRooms.has(roomCode)) {
        logger.info('SPOTIFY_POLL_LIFECYCLE', `Polling déjà actif pour ${roomCode}, skip start.`);
        return; // Déjà en cours pour cette salle
    }

    activeSpotifyRooms.add(roomCode);
    logger.info('SPOTIFY_POLL', `Polling démarré pour ${roomCode}. Salles actives: ${Array.from(activeSpotifyRooms)}`); // Log salles actives
    // Démarrer l'intervalle global s'il n'est pas déjà lancé
    if (!pollingIntervalId) {
        // --- LOG AJOUTÉ ---
        logger.info('SPOTIFY_POLL_LIFECYCLE', `Démarrage de setInterval (${POLLING_INTERVAL_MS}ms)`);
        // --- FIN LOG ---
        pollingIntervalId = setInterval(pollActiveRooms, POLLING_INTERVAL_MS);
    } else {
        // --- LOG AJOUTÉ ---
        logger.info('SPOTIFY_POLL_LIFECYCLE', `setInterval déjà actif (ID: ${pollingIntervalId})`);
        // --- FIN LOG ---
    }
}

function stopSpotifyPolling(roomCode) {
    if (activeSpotifyRooms.has(roomCode)) {
        activeSpotifyRooms.delete(roomCode);
        // Arrêter l'intervalle global si plus aucune salle n'est active
        if (activeSpotifyRooms.size === 0 && pollingIntervalId) {
            // --- LOG AJOUTÉ ---
            logger.info('SPOTIFY_POLL_LIFECYCLE', `Arrêt de setInterval (ID: ${pollingIntervalId}) car plus de salles actives.`);
            // --- FIN LOG ---
            clearInterval(pollingIntervalId);
            pollingIntervalId = null;
        }
    }
}

async function pollActiveRooms() {
    if (activeSpotifyRooms.size === 0) {
        // Sécurité: si l'intervalle tourne mais qu'il n'y a plus de salles, on l'arrête.
        if (pollingIntervalId) {
            logger.warn('SPOTIFY_POLL_LIFECYCLE', `Arrêt de setInterval (ID: ${pollingIntervalId}) depuis pollActiveRooms car activeSpotifyRooms est vide.`);
            clearInterval(pollingIntervalId);
            pollingIntervalId = null;
        }
        return;
    }

    // Utiliser Promise.allSettled pour lancer les vérifications en parallèle
    await Promise.allSettled(
        Array.from(activeSpotifyRooms).map(roomCode => checkAndNotifyTrackChange(roomCode))
    );
}

export = {
  pausePlayback,
  resumePlayback,
  skipToNext,
  seekPlayback,
  playTrack,
  searchTracks,
  playlistTracks,
  mute,
  unmute,
  skipToPrevious,
  getAuthorizationUrl,
  storeTokenForRoom,
  isRoomConnected,
  removeTokenForRoom,
  getAvailableDevices,
  getCurrentPlayback,
  checkAndNotifyTrackChange,
  startSpotifyPolling,
  stopSpotifyPolling,
};
