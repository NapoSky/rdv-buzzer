import modelsRoomModule = require('../../models/Room');
const { Room } = modelsRoomModule;
import logger = require('../../utils/logger');
import { roomLyrics } from '../../services/lyricsService';
import { currentPlayback } from '../../services/musicTrack';
import { sendRound, visibleLyricsLines } from '../../services/lyricsGameService';
import { sendWhoRound } from '../../services/whoGameService';
import { sendYearRound, yearLines } from '../../services/yearGameService';

/**
 * Gère la connexion d'un spectateur à une salle
 */
function handleJoinAsSpectator(socket, io, data) {
  const { roomCode } = data;
  
  try {
    const room = Room.get(roomCode);
    if (!room) {
      return socket.emit('error', { message: 'Salle introuvable' });
    }

    // MODIFICATION : Rejoindre la room Socket.IO normale pour recevoir TOUS les événements
    socket.join(roomCode);
    
    logger.info('SPECTATOR', 'Spectateur rejoint la salle', {
      socketId: socket.id,
      roomCode
    });

    // Ajouter les statuts de connexion aux données des joueurs
    const playersWithConnectionStatus = {};
    Object.keys(room.players).forEach(playerId => {
      playersWithConnectionStatus[playerId] = {
        ...room.players[playerId],
        connected: io.sockets.sockets.has(playerId)
      };
    });

    // Envoyer les données initiales
    socket.emit('spectator_room_data', {
      roomCode,
      players: playersWithConnectionStatus,
      options: room.options,
      currentTrack: Room.getPublicTrack(roomCode),
      artistFound: room.artistFound || false,
      titleFound: room.titleFound || false,
      buzzedBy: room.firstBuzz ? room.players[room.firstBuzz]?.pseudo : '',
      paused: room.paused || false
    });

  } catch (error) {
    logger.error('SPECTATOR', 'Erreur lors de la connexion spectateur', error);
    socket.emit('error', { message: 'Erreur de connexion' });
  }
}

/**
 * Met à jour les données pour les spectateurs quand il y a des changements
 */
function broadcastSpectatorUpdate(io, roomCode, room) {
  try {
    // Ajouter les statuts de connexion aux données des joueurs
    const playersWithConnectionStatus = {};
    Object.keys(room.players).forEach(playerId => {
      playersWithConnectionStatus[playerId] = {
        ...room.players[playerId],
        connected: io.sockets.sockets.has(playerId)
      };
    });

    // Envoyer la mise à jour aux spectateurs de cette salle
    io.to(roomCode).emit('spectator_room_data', {
      roomCode,
      players: playersWithConnectionStatus,
      options: room.options,
      currentTrack: Room.getPublicTrack(roomCode),
      artistFound: room.artistFound || false,
      titleFound: room.titleFound || false,
      buzzedBy: room.firstBuzz ? room.players[room.firstBuzz]?.pseudo : '',
      paused: room.paused || false,
      timestamp: Date.now() // Ajouter un timestamp pour détecter les mises à jour
    });

    logger.info('SPECTATOR', `Mise à jour diffusée pour ${roomCode}`, {
      playerCount: Object.keys(playersWithConnectionStatus).length,
      buzzedBy: room.firstBuzz ? room.players[room.firstBuzz]?.pseudo : null
    });

  } catch (error) {
    logger.error('SPECTATOR', 'Erreur lors de la diffusion spectateur', error);
  }
}

/**
 * Fonction utilitaire pour synchroniser les spectateurs après un changement de score
 */
function syncSpectatorsAfterScoreUpdate(io, roomCode, room) {
  broadcastSpectatorUpdate(io, roomCode, room);
}

/**
 * Attache les événements de spectateur au socket
 */
function attachEvents(socket, io) {
  socket.on('join_as_spectator', (data) => {
    handleJoinAsSpectator(socket, io, data);
    sendRound(socket, data?.roomCode);
    sendYearRound(socket, data?.roomCode);
    sendWhoRound(socket, data?.roomCode);
  });
  socket.on('spectator_lyrics', async (data, callback) => {
    if (typeof callback !== 'function') return;
    try {
      const room = Room.get(data?.roomCode);
      const lines = room && room.options.lyricsEnabled !== false
        && (visibleLyricsLines(room) ?? (!room.trackIsFullyFound ? yearLines(room) : null));
      callback(lines ? { lyrics: { synced: true, lines }, playback: currentPlayback(room) } : await roomLyrics(data?.roomCode));
    } catch {
      // Déjà journalisé par le service : la vue reste simplement sans paroles
      callback({ lyrics: null, playback: null });
    }
  });
}

export = {
  attachEvents,
  syncSpectatorsAfterScoreUpdate
};
