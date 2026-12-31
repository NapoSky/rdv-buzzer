// src/socket/handlers/roomHandlers.js
import { randomUUID } from 'node:crypto';
import modelsRoomModule = require('../../models/Room');
const { Room, defaultRoomOptions } = modelsRoomModule;
import utilsHelpersModule = require('../../utils/helpers');
const { generateRoomCode } = utilsHelpersModule;
import logger = require('../../utils/logger');
import roomService = require('../../services/roomService'); // Assurez-vous que c'est importé
import type { RoomOptions } from '../../types/game';
import { getRoomMusicProvider, musicProviders } from '../../services/musicProviders';
import analyticsService = require('../../services/analyticsService');
import { lyricsDetail } from '../../services/lyricsService';
import { verifyToken } from '../../services/authService';
import { attachLyricsGameHandlers, sendRound, updateLyricsPause } from '../../services/lyricsGameService';
import buzzHandlers = require('./buzzHandlers');
import { attachWhoGameHandlers, sendWhoRound, validWhoSettings } from '../../services/whoGameService';
import { attachYearGameHandlers, sendYearRound } from '../../services/yearGameService';

const unauthorized = { error: 'Session administrateur expirée, reconnectez-vous', unauthorized: true };

// Sans réponse dans ce délai, le téléphone est considéré comme parti (batterie vide, réseau coupé)
const SEAT_CHECK_MS = 2000;

const checkSeat = (holder, roomCode: string): Promise<boolean> =>
  holder.timeout(SEAT_CHECK_MS).emitWithAck('seat_check', { roomCode }).then(Boolean, () => false);

/** Clé remise au téléphone qui tient un pseudo. Renouvelée à chaque reprise, pour que l'ancien ne puisse pas la reprendre. */
function seatKey(room, pseudo: string, kept?: string) {
  const key = kept || randomUUID();
  (room.seatKeys ??= new Map<string, string>()).set(pseudo, key);
  return key;
}

/**
 * Attache les événements de salle au socket
 * @param {Socket} socket - Socket client
 * @param {Server} io - Instance Socket.IO
 */
function attachEvents(socket, io) {
  // Création d'une salle - Accepte maintenant les options
  socket.on('create_room', (options, callback) => handleCreateRoom(socket, options, callback));
  
  // Rejoindre une salle
  socket.on('join_room', (data, callback) => {
    handleJoinRoom(socket, io, data, callback);
    sendRound(socket, data?.roomCode);
    sendYearRound(socket, data?.roomCode);
    sendWhoRound(socket, data?.roomCode);
  });
  
  // Mise en pause ou reprise de la partie
  socket.on('pause_game', (data) => handlePauseGame(socket, io, data));
  
  // Paroles de la vue spectateur
  socket.on('set_lyrics_auto_next', (data) => handleSetLyricsOption(socket, io, data, 'lyricsAutoNext'));
  socket.on('set_lyrics_enabled', (data) => handleSetLyricsOption(socket, io, data, 'lyricsEnabled'));
  socket.on('set_lyrics_word_by_word', (data) => handleSetLyricsOption(socket, io, data, 'lyricsWordByWord'));
  socket.on('lyrics_detail', (data, callback) => handleLyricsDetail(socket, data, callback));
  
  // Fermeture d'une salle
  socket.on('close_room', (data, callback) => handleCloseRoom(socket, io, data, callback));
  
  // Expulsion d'un joueur
  socket.on('kick_player', (data, callback) => handleKickPlayer(socket, io, data, callback));
  
  // Déconnexion
  socket.on('disconnect', (reason) => handleDisconnect(socket, io, reason));

  attachLyricsGameHandlers(socket, io);
  attachYearGameHandlers(socket, io);
  attachWhoGameHandlers(socket, io);

  for (const provider of musicProviders.values()) provider.attachSocketHandlers?.(socket, io);
}

/**
 * Crée une nouvelle salle
 * @param {object} options - Options de configuration de la salle
 */
function handleCreateRoom(socket, { token, ...options }, callback) {
  try {
    const role = verifyToken(token);
    if (!role) return callback(unauthorized);

    logger.info('ROOM', 'Tentative de création de salle', { socketId: socket.id, options });

    // Validation simple des options (peut être étendue)
    const validatedOptions: RoomOptions = {
      roomType: ['Standard', 'Titre/Artiste'].includes(options?.roomType) ? options.roomType : defaultRoomOptions.roomType,
      pointsCorrect: typeof options?.pointsCorrect === 'number' && options.pointsCorrect >= 0 ? options.pointsCorrect : defaultRoomOptions.pointsCorrect,
      pointsWrong: typeof options?.pointsWrong === 'number' && options.pointsWrong >= 0 ? options.pointsWrong : defaultRoomOptions.pointsWrong,
      penaltyDelay: typeof options?.penaltyDelay === 'number' && options.penaltyDelay >= 0 ? options.penaltyDelay : defaultRoomOptions.penaltyDelay,
      correctAnswerDelay: typeof options?.correctAnswerDelay === 'number' && options.correctAnswerDelay >= 0 ? options.correctAnswerDelay : defaultRoomOptions.correctAnswerDelay,
      // Un opérateur ne peut pas alimenter le classement
      saveRoom: role === 'admin_operator' ? false : typeof options?.saveRoom === 'boolean' ? options.saveRoom : defaultRoomOptions.saveRoom,
      spotifyEnabled: typeof options?.spotifyEnabled === 'boolean' ? options.spotifyEnabled : defaultRoomOptions.spotifyEnabled,
    };
      
    if (options?.lyricsGame === true) {
      validatedOptions.lyricsGame = true;
      if (options.lyricsAutoNext === false) validatedOptions.lyricsAutoNext = false;
      for (const delay of ['lyricsAnswerDelay', 'lyricsNextDelay'] as const) {
        if (Number.isInteger(options[delay])) validatedOptions[delay] = Math.min(60, Math.max(3, options[delay]));
      }
      validatedOptions.roomType = 'Standard';
    }

    if (options?.yearGame === true && !validatedOptions.lyricsGame) {
      validatedOptions.yearGame = true;
      if (options.yearAutoNext === false) validatedOptions.yearAutoNext = false;
      validatedOptions.roomType = 'Standard';
      if (Number.isFinite(options.yearAnswerSeconds)) {
        validatedOptions.yearAnswerSeconds = Math.min(120, Math.max(5, Math.round(options.yearAnswerSeconds)));
      }
    }

    if (options?.whoGame === true && !validatedOptions.lyricsGame && !validatedOptions.yearGame) {
      validatedOptions.whoGame = true;
      Object.assign(validatedOptions, validWhoSettings(options));
      validatedOptions.roomType = 'Standard';
    }

    if (options?.musicProvider !== undefined) {
      validatedOptions.musicProvider = musicProviders.has(options.musicProvider) ? options.musicProvider : null;
      validatedOptions.spotifyEnabled = validatedOptions.musicProvider === 'spotify';
    }

    // Générer un code unique pour la salle
    const roomCode = generateRoomCode();
    
    // Initialiser la salle avec les options validées
    Room.create(roomCode, socket.id, validatedOptions);
    
    // Initialiser les analytics pour cette room
    analyticsService.initRoomAnalytics(roomCode);
    
    // Faire rejoindre la salle au créateur
    socket.join(roomCode);
    
    // Persister la room dans Redis (backup)
    Room.persistToRedis(roomCode).catch(err => {
      logger.error('ROOM', 'Erreur lors de la persistence Redis à la création', err);
    });
    
    logger.info('ROOM', 'Salle créée', { roomCode, socketId: socket.id, options: validatedOptions });
    // Renvoyer le code et les options utilisées
    callback({ roomCode, roomOptions: validatedOptions });
  } catch (error) {
    logger.error('ROOM', 'Erreur lors de la création de salle', error);
    callback({ error: 'Erreur lors de la création de la salle' });
  }
}

/**
 * Gère la connexion d'un joueur à une salle
 * @param {string} [gone] - socket qui occupait la place et n'a pas répondu à la vérification
 */
function handleJoinRoom(socket, io, data, callback, gone?: string) {
  const { roomCode, pseudo, isAdmin, forceOwnership, token, playerToken: claim } = data; // Assurez-vous que ces variables sont bien extraites

  try {
    // Vérification du pseudo
    if (pseudo && pseudo.length > 30) {
      return callback({ error: 'Le pseudo ne doit pas dépasser 30 caractères' });
    }
    
    const room = Room.get(roomCode);
    
    // Vérification de l'existence de la salle
    if (!room) {
      return callback({ closed: true });
    }

    if (isAdmin) {
      if (!verifyToken(token)) return callback(unauthorized);

      // CAS 1: L'admin qui rejoint EST l'admin actuel (reconnexion ou juste après création)
      if (room.adminId === socket.id) {
        logger.info('ROOM', `Admin ${pseudo} (${socket.id}) se reconnecte ou rejoint après création pour ${roomCode}`);
        // S'assurer que l'entrée joueur existe et est marquée comme connectée
        if (!room.players[socket.id]) {
          // Sécurité : si l'entrée joueur manque, l'ajouter
           Room.addPlayer(roomCode, socket.id, { pseudo, score: 0, buzzed: false, isAdmin: true, disconnected: false });
           logger.info('ROOM', `Entrée joueur manquante pour admin ${socket.id} dans ${roomCode}, ajoutée.`);
        } else {
          room.players[socket.id].disconnected = false; // Marquer comme reconnecté
        }
        socket.join(roomCode);
        io.to(roomCode).emit('admin_connected');
        io.to(roomCode).emit('update_players', room.players);

        // --- CORRECTION : Utiliser getClientState ---
        const clientState = Room.getClientState(roomCode, true);
        if (clientState) {
            //logger.info('JOIN_ROOM_DEBUG', `Préparation de la réponse pour ADMIN RECONNECTÉ ${socket.id} dans ${roomCode}`);
            return callback(clientState); // Envoyer l'état complet unifié
        } else {
            //logger.error('JOIN_ROOM_DEBUG', `Erreur: clientState null pour ADMIN RECONNECTÉ ${socket.id}`);
            return callback({ error: 'Erreur interne (admin reconnect)' });
        }
        // --- FIN CORRECTION ---
      }
      // CAS 2: Pas d'admin actuel OU prise de contrôle forcée
      else if (!room.adminId || forceOwnership || room.players[room.adminId]?.disconnected) {
        const oldAdminId = room.adminId; // Sauvegarder l'ancien ID s'il existe
        logger.info('ROOM', `Prise de contrôle admin par ${pseudo} (${socket.id}) pour ${roomCode}. Ancien admin: ${oldAdminId || 'aucun'}`);

        // Définir le nouvel admin ID
        Room.setAdminId(roomCode, socket.id);

        // Supprimer l'ancien joueur admin si takeover
        if (oldAdminId) {
          Room.removePlayer(roomCode, oldAdminId); // Assurez-vous que removePlayer gère l'ID inexistant
        }

        // Assurer une entrée propre pour le nouvel admin (supprimer d'abord au cas où, puis ajouter)
        Room.removePlayer(roomCode, socket.id);
        Room.addPlayer(roomCode, socket.id, { pseudo, score: 0, buzzed: false, isAdmin: true, disconnected: false });

        socket.join(roomCode);
        io.to(roomCode).emit('admin_connected');
        io.to(roomCode).emit('update_players', room.players);

        // --- CORRECTION : Utiliser getClientState ---
        const clientState = Room.getClientState(roomCode, true);
        if (clientState) {
            //logger.info('JOIN_ROOM_DEBUG', `Préparation de la réponse pour NOUVEL ADMIN ${socket.id} dans ${roomCode}`);
            return callback(clientState); // Envoyer l'état complet unifié
        } else {
            //logger.error('JOIN_ROOM_DEBUG', `Erreur: clientState null pour NOUVEL ADMIN ${socket.id}`);
            return callback({ error: 'Erreur interne (new admin)' });
        }
        // --- FIN CORRECTION ---
      }
      // CAS 3: Un admin existe déjà, ce n'est pas ce socket, et pas de forceOwnership
      else {
        // --- CORRECTION DU LOGGER ---
        logger.info('ROOM', `Tentative de connexion admin ${socket.id} refusée pour ${roomCode}`, { adminId: room.adminId });
        // --- FIN CORRECTION DU LOGGER ---
        return callback({
          error: 'Un autre administrateur est déjà actif dans cette salle.',
          roomOptions: room.options // Garder les options ici pour info dans le cas d'erreur
        });
      }
      // --- FIN NOUVELLE LOGIQUE ADMIN ---
    }

    // Vérification d'unicité du pseudo
    if (!isAdmin && Object.values(room.players).some(player => player.pseudo === pseudo)) {
      // Si le joueur existe déjà, restaurer ses informations
      const existingPlayer = Object.entries(room.players)
        .find(([id, player]) => player.pseudo === pseudo);

      if (existingPlayer) {
        const [existingPlayerId, playerData] = existingPlayer;
        // Reprendre l'entrée de l'admin donnerait son statut
        if (playerData.isAdmin) return callback({ error: 'Ce pseudo est déjà pris' });

        const provesSeat = !!claim && room.seatKeys?.get(pseudo) === claim;
        const holder = io.sockets.sockets.get(existingPlayerId);
        // Une place n'est gardée que tant que son téléphone répond, sauf s'il prouve être le même
        if (!provesSeat && existingPlayerId !== socket.id && !playerData.disconnected && holder && existingPlayerId !== gone) {
          checkSeat(holder, roomCode).then(present => {
            if (!socket.connected) return;
            if (present) return callback({ error: 'Ce pseudo est déjà pris' });
            handleJoinRoom(socket, io, data, callback, existingPlayerId);
          });
          return;
        }
        if (existingPlayerId !== socket.id) {
          io.to(existingPlayerId).emit('seat_taken');
          io.in(existingPlayerId).socketsLeave(roomCode);
          if (room.firstBuzz === existingPlayerId) {
            Room.resetBuzz(roomCode);
            playerData.buzzed = false;
            io.to(roomCode).emit('reset_buzzer');
          }
        }

        // Supprimer l'ancienne entrée socket
        Room.removePlayer(roomCode, existingPlayerId);
        // Ajouter la nouvelle entrée socket avec les données existantes
        Room.addPlayer(roomCode, socket.id, { ...playerData, disconnected: false });

        socket.join(roomCode);
        io.to(roomCode).emit('update_players', room.players);

        // --- MODIFICATION ---
        // Renvoyer l'état complet, comme pour un nouveau joueur
        const clientState = Room.getClientState(roomCode);
        if (clientState) {
            //logger.info('JOIN_ROOM_DEBUG', `Préparation de la réponse pour client RECONNECTÉ ${socket.id} dans ${roomCode}`, {
            //    clientStatePayload: JSON.stringify(clientState) // Logguer le payload complet
            //});
            const penalty = room.players[socket.id]?.penalty;
            return callback({ ...clientState, playerToken: seatKey(room, pseudo, provesSeat && claim), ...(penalty && { penalty: { ...penalty } }) });
        } else {
            // Sécurité : si getClientState échoue, renvoyer une erreur
            //logger.error('JOIN_ROOM_DEBUG', `Erreur: clientState est null pour ${roomCode} lors de la RECONNEXION de ${socket.id}`);
            return callback({ error: 'Erreur interne lors de la récupération de l\'état de la salle après reconnexion' });
        }
      }

      // Gérer le cas où le pseudo est pris par quelqu'un d'autre (logique inchangée)
      return callback({ error: 'Ce pseudo est déjà pris' });
    }

    // --- RÉCONCILIATION AVEC JOUEURS PERSISTÉS (REDIS) ---
    // Si la room a été restaurée depuis Redis, vérifier si ce pseudo correspond à un joueur persisté
    let initialScore = 0;
    if (room._persistedPlayers && Array.isArray(room._persistedPlayers)) {
      const persistedIndex = room._persistedPlayers.findIndex(p => p.pseudo === pseudo && !p.isAdmin);
      if (persistedIndex !== -1) {
        const persistedPlayer = room._persistedPlayers[persistedIndex];
        initialScore = persistedPlayer.score || 0;
        // Retirer ce joueur de la liste des joueurs persistés
        room._persistedPlayers.splice(persistedIndex, 1);
        logger.info('ROOM', `Joueur ${pseudo} réconcilié depuis Redis avec score ${initialScore}`, { roomCode });
      }
    }

    // --- LOGIQUE POUR NOUVEAU JOUEUR ---
    // Ajouter le joueur à la salle (avec le score restauré si disponible)
    Room.addPlayer(roomCode, socket.id, {
      pseudo,
      score: initialScore, // Utiliser le score persisté ou 0
      buzzed: false,
      isAdmin: false, // Un admin est déjà traité plus haut
      disconnected: false
    });

    socket.join(roomCode);
    io.to(roomCode).emit('update_players', room.players);

    const musicProvider = getRoomMusicProvider(room.options);
    if (musicProvider?.isConnected(roomCode)) musicProvider.startMonitoring(roomCode);

    logger.info('ROOM', 'Joueur a rejoint la salle', {
      socketId: socket.id,
      roomCode,
      pseudo,
      isAdmin: !!isAdmin
    });

    // La réponse pour un joueur normal (nouveau ou reconnecté) utilise getClientState
    const clientState = Room.getClientState(roomCode);
    if (clientState) {
        //logger.info('JOIN_ROOM_DEBUG', `Préparation de la réponse pour client standard ${socket.id} dans ${roomCode}`, {
        //    clientStatePayload: JSON.stringify(clientState) // Logguer le payload complet
        //});
        callback({ ...clientState, playerToken: seatKey(room, pseudo) });
    } else {
        //logger.error('JOIN_ROOM_DEBUG', `Erreur: clientState est null pour ${roomCode} lors de la réponse à ${socket.id}`);
        callback({ error: 'Erreur interne lors de la récupération de l\'état de la salle' }); // Sécurité
    }
    
  } catch (error) {
    logger.error('ROOM', 'Erreur lors de l\'inscription', error);
    callback({ error: 'Erreur interne lors de l\'inscription dans la salle' });
  }
}

/**
 * Gère la mise en pause ou reprise de la partie
 */
function handlePauseGame(socket, io, data) {
  try {
    const { roomCode, pause } = data;
    const room = Room.get(roomCode);
    
    if (!room) return;
    if (room.adminId !== socket.id) return;
    
    Room.setPaused(roomCode, pause);
    
    // Notifier tous les joueurs
    io.to(roomCode).emit('game_paused', { paused: pause });
    if (updateLyricsPause(io, room)) {
      Room.setJudgmentInProgress(roomCode, false);
      buzzHandlers.handleResetBuzzer(socket, io, { roomCode, liftPenalties: true });
    }
    
    if (!pause) {
      // Lors de la reprise, réafficher que l'admin est présent
      io.to(roomCode).emit('admin_connected');
      io.to(roomCode).emit('update_players', room.players);
    }
    
    logger.info('ROOM', pause ? 'Partie mise en pause' : 'Partie reprise', {
      roomCode
    });
  } catch (error) {
    logger.error('ROOM', 'Erreur lors de la mise en pause/reprise', error);
  }
}

async function handleLyricsDetail(socket, data, callback) {
  if (typeof callback !== 'function') return;
  const room = Room.get(data?.roomCode);
  if (!room || room.adminId !== socket.id) return callback(null);
  try {
    callback(await lyricsDetail(data.roomCode));
  } catch {
    // Déjà journalisé par le service
    callback(null);
  }
}

function handleSetLyricsOption(socket, io, data, option: 'lyricsEnabled' | 'lyricsWordByWord' | 'lyricsAutoNext') {
  const room = Room.get(data?.roomCode);
  if (!room || room.adminId !== socket.id || typeof data.enabled !== 'boolean') return;

  room.options[option] = data.enabled;
  io.to(data.roomCode).emit('room_options_updated', room.options);
  Room.persistToRedis(data.roomCode).catch(error => {
    logger.error('ROOM', 'Erreur de persistence Redis', error);
  });
}

/**
 * Ferme une salle
 */
function handleCloseRoom(socket, io, data, callback) {
  try {
    const { roomCode } = data;
    // Pas besoin d'un argument 'saveRoom' ici, on utilise l'option stockée
    const verifyResult = verifyRoomAndAdmin(roomCode, socket.id, callback);
    if (!verifyResult.success) return;
    
    const room = verifyResult.room;
    const shouldSave = room.options?.saveRoom ?? true; // Utiliser l'option de la salle, défaut à true

    getRoomMusicProvider(room.options)?.stopMonitoring(roomCode);

    // Utiliser le service commun en passant l'option de sauvegarde
    roomService.closeRoom(roomCode, io, shouldSave)
      .then(result => {
        if (!result.success) {
          // Renvoyer l'erreur et si les données ont été sauvegardées (probablement false ici)
          return callback({ error: result.error, dataSaved: result.dataSaved });
        }
        
        logger.info('ROOM', 'Salle fermée via socket', { roomCode, saved: result.dataSaved });
        // Confirmer le succès et si les données ont été sauvegardées
        callback({ success: true, dataSaved: result.dataSaved });
      })
      .catch(error => {
        logger.error('ROOM', 'Erreur lors de l\'appel à roomService.closeRoom via socket', error);
        callback({ error: 'Erreur interne lors de la fermeture de la salle', dataSaved: false });
      });
  } catch (error) {
    logger.error('ROOM', 'Erreur inattendue lors de la fermeture de la salle', error);
    callback({ error: 'Erreur interne lors de la fermeture de la salle', dataSaved: false });
  }
}

/**
 * Expulse un joueur de la salle
 */
function handleKickPlayer(socket, io, data, callback) {
  try {
    const { roomCode, playerId } = data;
    const result = verifyRoomAndAdmin(roomCode, socket.id, callback);
    if (!result.success) return;
    const room = result.room;
    
    if (!room.players[playerId]) {
      return callback({ error: 'Joueur inexistant' });
    }
    
    const kickedPseudo = room.players[playerId].pseudo;
    
    // Notifier le joueur expulsé
    io.to(playerId).emit('kicked', { roomCode });
    
    // Supprimer le joueur
    Room.removePlayer(roomCode, playerId);
    
    // Mettre à jour pour les autres joueurs
    io.to(roomCode).emit('update_players', room.players);
    
    logger.info('ROOM', 'Joueur expulsé', {
      roomCode,
      playerId,
      pseudo: kickedPseudo
    });
    
    callback({ success: true, kickedPseudo });
  } catch (error) {
    logger.error('ROOM', 'Erreur lors de l\'expulsion d\'un joueur', error);
    callback({ error: 'Erreur interne lors de l\'expulsion' });
  }
}

/**
 * Gère la déconnexion d'un client
 */
function handleDisconnect(socket, io, reason) {
  try {
    logger.info('ROOM', 'Client déconnecté', {
      socketId: socket.id,
      reason
    });
    
    let adminDisconnectedRoom = null;

    // Vérifier toutes les salles où le joueur pourrait être
    for (const roomCode in Room.getAll()) {
      const room = Room.get(roomCode);
      
      // Si le joueur déconnecté est l'admin
      if (room.adminId === socket.id) {
        adminDisconnectedRoom = roomCode; // Marquer la salle pour traitement différé
        // Ne pas arrêter le polling ici tout de suite, attendre le timeout
      }
      
      // Si le joueur existe dans cette salle
      if (room.players[socket.id]) {
        // Marquer le joueur comme déconnecté
        room.players[socket.id].disconnected = true;
        
        logger.info('ROOM', 'Joueur marqué comme déconnecté', {
          roomCode,
          pseudo: room.players[socket.id].pseudo
        });
        
        // Informer les autres joueurs
        io.to(roomCode).emit('update_players', room.players);
        
        // Si le joueur était le premier à buzzer, réinitialiser
        if (room.firstBuzz === socket.id) {
          Room.resetBuzz(roomCode);
          io.to(roomCode).emit('reset_buzzer');
        }
      }
    }

    // Traitement différé pour la déconnexion de l'admin
    if (adminDisconnectedRoom) {
      const code = adminDisconnectedRoom; // Copier la variable pour le scope du timeout
      setTimeout(() => {
        const currentRoom = Room.get(code);
        // Vérifier si la salle existe toujours et si l'admin n'a pas été remplacé entre temps
        if (currentRoom && currentRoom.adminId === socket.id) {
          currentRoom.adminId = null; // Marquer l'admin comme absent
          Room.setPaused(code, true); // Mettre en pause
          io.to(code).emit('admin_disconnected');
          io.to(code).emit('game_paused', { paused: true });
          logger.info('ROOM', `Admin ${socket.id} déconnecté après délai pour ${code}, partie mise en pause.`); // Mettre à jour le log
        } else if (currentRoom) {
             logger.info('ROOM', `Admin ${socket.id} s'est reconnecté ou a été remplacé dans ${code} avant timeout.`);
        }
      }, 1500); // Délai existant
    }
  } catch (error) {
    logger.error('ROOM', 'Erreur lors de la déconnexion', error);
  }
}

/**
 * Vérifie l'existence d'une salle et les permissions d'administration
 * @returns {Object} Résultat avec {success, room, error} ou appelle callback si erreur
 */
function verifyRoomAndAdmin(roomCode, socketId, callback = null) {
  const room = Room.get(roomCode);
  
  if (!room) {
    if (callback) callback({ error: 'Salle inexistante' });
    return { success: false, error: 'Salle inexistante' };
  }
  
  if (room.adminId !== socketId) {
    if (callback) callback({ error: 'Non autorisé' });
    return { success: false, error: 'Non autorisé' };
  }
  
  return { success: true, room };
}

export = {
  attachEvents
};