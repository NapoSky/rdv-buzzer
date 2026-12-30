import type { BuzzResponse, CreateRoomResponse, JoinRoomResponse, RoomAcknowledgement, RoomOptions } from '../../types/game';
// src/services/socket/socketService.js
import { io, type Socket } from 'socket.io-client';
import { getServerTime } from './serverTimeManager';
import { adminToken, clearAdminToken } from '../adminSession';
import { storage } from '../../utils/storage';

const SOCKET_SERVER_URL = import.meta.env.VITE_BACKEND_URL;
let socket: Socket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;

export const initializeSocket = () => {
  if (socket) {
    if (!socket.active) socket.connect();
    return socket;
  }

  const client = io(SOCKET_SERVER_URL, {
    transports: ['websocket'],
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 10000,
  });
  socket = client;

  client.on('connect', () => clearTimeout(reconnectTimer));
  client.on('disconnect', reason => {
    // The manager already reconnects transport failures on this same instance.
    if (reason === 'io server disconnect') {
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => client.connect(), 2000);
    }
  });
  return client;
};

const ensureSocketConnection = () => {
  const client = initializeSocket();
  if (client.connected) return Promise.resolve(client);

  return new Promise<Socket>((resolve, reject) => {
    const onConnect = () => {
      clearTimeout(timeout);
      resolve(client);
    };
    const timeout = setTimeout(() => {
      client.off('connect', onConnect);
      reject(new Error('Impossible de se connecter au serveur'));
    }, 3000);
    client.once('connect', onConnect);
  });
};

export const getSocket = () => socket ?? initializeSocket();

// Création de salle avec logs détaillés et gestion d'erreur
export const createRoom = async (options: Partial<RoomOptions>) => { // Accepter les options en argument
  try {
    const socket = await ensureSocketConnection();

    console.log('Émission de create_room avec options:', options, 'depuis socket ID:', socket.id);

    return new Promise<CreateRoomResponse>((resolve, reject) => {
      const timeout = setTimeout(() => {
        console.error('Timeout lors de la création de salle');
        reject(new Error('Délai de création de salle dépassé'));
      }, 5000);

      // Envoyer les options au backend
      socket.emit('create_room', { ...options, token: adminToken() }, (response) => {
        clearTimeout(timeout);
        if (response?.unauthorized) clearAdminToken();

        if (response && response.error) {
          console.error('Erreur serveur lors de la création de salle:', response.error);
          reject(new Error(response.error));
        } else if (response && response.roomCode) {
          console.log('Salle créée avec code:', response.roomCode, 'Options reçues par serveur:', response.options); // Log options confirmées par serveur si dispo
          resolve(response);
        } else {
          console.error('Réponse invalide de création de salle:', response);
          reject(new Error('Réponse serveur invalide'));
        }
      });
    });
  } catch (error) {
    console.error('Erreur lors de la préparation de la socket pour createRoom:', error);
    throw error; // Rethrow pour que l'appelant puisse gérer
  }
};

// Rejoindre une salle avec logs détaillés
export const joinRoom = async (roomCode, pseudo, isAdmin = false, forceOwnership = false) => {
  // Preuve remise par le serveur : elle permet de retrouver sa place et son score
  const playerTokenKey = `player_token_${roomCode}_${pseudo}`;
  try {
    // Vérifier si le joueur a été kické de cette salle
    if (!isAdmin && localStorage.getItem('kicked_from_' + roomCode) === 'true') {
      console.warn(`Tentative rejetée: ${pseudo} a été kické de la salle ${roomCode}`);
      return { error: "Vous avez été expulsé de cette salle par l'admin." };
    }

    const socket = await ensureSocketConnection();
    
    console.log(`Tentative de rejoindre la salle ${roomCode} avec ${pseudo} (Admin: ${isAdmin})`);
    
    return new Promise<JoinRoomResponse>((resolve, reject) => {
      const timeout = setTimeout(() => {
        console.error('Timeout lors de la jointure de salle');
        reject(new Error('Délai de jointure de salle dépassé'));
      }, 10000);
      
      socket.emit('join_room', { roomCode, pseudo, isAdmin, forceOwnership, token: isAdmin ? adminToken() : undefined, playerToken: storage.getItem(playerTokenKey) }, (response) => {
        clearTimeout(timeout);
        if (response?.unauthorized) clearAdminToken();
        
        if (response && response.error) {
          console.error('Erreur serveur lors de la jointure:', response.error);
          reject(new Error(response.error));
        } else if (response && response.closed) {
          // AJOUT: Traiter spécifiquement le cas d'une salle fermée ou inexistante
          reject(new Error("La salle n'existe pas ou a été fermée"));
        } else {
          if (response?.playerToken) storage.setItem(playerTokenKey, response.playerToken);
          console.log(`${pseudo} a rejoint la salle ${roomCode} avec succès`);
          resolve(response);
        }
      });
      
      if (isAdmin && forceOwnership) {
        socket.emit('admin_reconnected', { roomCode });
      }
    });
  } catch (error) {
    console.error('Erreur lors de la préparation de la socket pour rejoindre:', error);
    throw error;
  }
};

// Autres fonctions de service
export const closeRoom = (roomCode: string, saveRoom?: boolean) => { // Accepter saveRoom en argument
  const socket = getSocket();
  return new Promise<RoomAcknowledgement>((resolve) => {
    console.log(`Émission de close_room pour ${roomCode} avec saveRoom: ${saveRoom}`);
    // Envoyer roomCode et saveRoom au backend
    socket.emit('close_room', { roomCode, saveRoom }, (response) => {
      console.log(`Réponse de close_room pour ${roomCode}:`, response);
      resolve(response);
    });
  });
};

export const buzz = (roomCode, pseudo, callback: (response: BuzzResponse) => void = () => {}) => {
  const socket = getSocket();
  socket.emit('buzz', { 
    roomCode, 
    pseudo,
    clientTimestamp: getServerTime() // ⏱️ UTILISE LE TEMPS SERVEUR SYNCHRONISÉ
  }, callback);
};

export const resetBuzzer = (roomCode, liftPenalties = false) => {
  const socket = getSocket();
  console.log(`Émission de reset_buzzer pour ${roomCode}`);
  socket.emit('reset_buzzer', { roomCode, liftPenalties });
};

export const togglePause = (roomCode, pauseState) => {
  const socket = getSocket();
  console.log(`Toggle pause: salle=${roomCode}, état=${pauseState}`);
  
  return new Promise<RoomAcknowledgement>((resolve) => {
    socket.emit('pause_game', { roomCode, pause: pauseState }, (response) => {
      console.log('Réponse du serveur au toggle_pause:', response);
      resolve(response);
    });
  });
};

// src/services/socket/socketService.js
export const kickPlayer = (roomCode, playerId, pseudo = null) => {
  const socket = getSocket();
  return new Promise<RoomAcknowledgement>((resolve) => {
    socket.emit('kick_player', { roomCode, playerId, pseudo }, (response) => {
      resolve(response);
    });
  });
};

// Méthodes directes de socket.io
export const on = (event, callback) => {
  const socket = getSocket();
  socket.on(event, callback);
};

export const off = (event, callback?) => {
  if (!socket) return;
  if (callback) {
    socket.off(event, callback);
  } else {
    socket.off(event);
  }
};

// Centralise l'émission de l'événement de jugement vers le backend
export const judgeResponse = (roomCode, playerId, judgementType) => {
  const socket = getSocket();
  console.log(`Émission de judge_response: room=${roomCode}, player=${playerId}, judgement=${judgementType}`);
  socket.emit('judge_response', {
    roomCode,
    playerId,
    judgment: judgementType // 'correct', 'incorrect', 'correct_title', 'correct_artist', 'correct_both'
  });
};

/**
 * Émet un événement pour ajuster manuellement le score d'un joueur.
 * @param {string} roomCode - Le code de la salle.
 * @param {string} playerId - L'ID du joueur dont le score doit être ajusté.
 * @param {number} adjustment - La valeur à ajouter (positive ou négative) au score.
 */
export const adjustScore = (roomCode, playerId, adjustment) => {
  if (!socket) {
    console.error('Socket non initialisée pour adjustScore');
    return;
  }
  console.log(`[SocketService] Émission adjust_score: room=${roomCode}, player=${playerId}, adjustment=${adjustment}`);
  socket.emit('adjust_score', {
    roomCode,
    playerId,
    adjustment // Envoyer directement l'ajustement numérique
  });
};

/**
 * Demande au serveur de forcer l'affichage du titre pour tous les clients.
 * @param {string} roomCode - Le code de la salle.
 */
export const forceShowTitle = (roomCode) => {
  const socket = getSocket();
  if (socket && roomCode) {
    socket.emit('force_show_title', { roomCode }); // Événement envoyé au backend
  } else {
    console.error("Socket non dispo ou roomCode manquant pour forceShowTitle");
  }
};

/**
 * Demande au serveur de forcer l'affichage de l'artiste pour tous les clients.
 * @param {string} roomCode - Le code de la salle.
 */
export const forceShowArtist = (roomCode) => {
  const socket = getSocket();
  if (socket && roomCode) {
    socket.emit('force_show_artist', { roomCode }); // Événement envoyé au backend
  } else {
    console.error("Socket non dispo ou roomCode manquant pour forceShowArtist");
  }
};

/**
 * Demande au serveur de masquer le titre pour tous les clients.
 * @param {string} roomCode - Le code de la salle.
 */
export const forceHideTitle = (roomCode) => {
  // Correction: Utiliser la même structure que forceShowTitle
  const socket = getSocket();
  if (socket && roomCode) {
    socket.emit('force_hide_title', { roomCode });
  } else {
    console.error("Socket non dispo ou roomCode manquant pour forceHideTitle");
  }
};

/**
 * Demande au serveur de masquer l'artiste pour tous les clients.
 * @param {string} roomCode - Le code de la salle.
 */
export const forceHideArtist = (roomCode) => {
  // Correction: Utiliser la même structure que forceShowArtist
  const socket = getSocket();
  if (socket && roomCode) {
    socket.emit('force_hide_artist', { roomCode });
  } else {
    console.error("Socket non dispo ou roomCode manquant pour forceHideArtist");
  }
};