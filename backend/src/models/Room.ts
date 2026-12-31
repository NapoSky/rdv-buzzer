import { roomMusicProviderId } from '../types/music';
import type { Player, RoomOptions, RoomState, SavedRoom, Track } from '../types/game';

// Structure en mémoire pour les salles
// Sans prototype : les codes de salle et ids de joueur viennent des clients ("__proto__", "constructor"...)
const rooms: Record<string, RoomState> = Object.create(null);

// Options par défaut pour une salle
const defaultRoomOptions: RoomOptions = {
  roomType: 'Titre/Artiste', // Ajouté pour correspondre à l'usage
  pointsCorrect: 10,
  pointsWrong: 9,
  penaltyDelay: 5,
  correctAnswerDelay: 1, // Délai en secondes après une bonne réponse (quand Spotify actif)
  saveRoom: true,
  // --- Ajout pour Spotify ---
  spotifyEnabled: false, // Désactivé par défaut
  // --- Fin Ajout ---
};

class Room {
  static create(roomCode, adminId: string, options: Partial<RoomOptions> = {}) {
    const roomOptions = {
      ...defaultRoomOptions,
      ...options,
      spotifyEnabled: typeof options?.spotifyEnabled === 'boolean' ? options.spotifyEnabled : defaultRoomOptions.spotifyEnabled,
      roomType: ['Standard', 'Titre/Artiste'].includes(options?.roomType)
                ? options.roomType
                : defaultRoomOptions.roomType,
    };

    rooms[roomCode] = {
      code: roomCode, // ✅ AJOUT : Stocker le code dans l'objet room
      adminId,
      players: Object.create(null), // { socketId: { pseudo, score, isAdmin, disconnected, buzzed } }
      paused: false,
      firstBuzz: null, // Utiliser firstBuzz comme vu dans buzzHandlers.js
      lastBuzz: null,
      judgmentInProgress: false, // ✅ SYNCHRONISATION : Bloquer les buzz pendant jugement
      options: roomOptions, // Stocker les options ici

      // --- LOGIQUE GÉNÉRIQUE (fonctionne avec ou sans Spotify) ---
      currentTrack: null, // Peut être une piste Spotify ou une question manuelle
      artistFound: false,
      titleFound: false,
      trackIsFullyFound: false, // Calculé selon le roomType et les états found

      // --- OPTIONNEL : Métadonnées Spotify ---
      spotifyConnected: roomOptions.spotifyEnabled,
    };

    return rooms[roomCode];
  }

  static get(roomCode) {
    return rooms[roomCode];
  }

  static getAll() {
    return rooms;
  }

  static delete(roomCode) {
    const room = rooms[roomCode];
    delete rooms[roomCode];
    return room;
  }

  static addPlayer(roomCode, socketId: string, playerData: Player) {
    if (!rooms[roomCode]) return null;
    rooms[roomCode].players[socketId] = playerData;
    return rooms[roomCode].players[socketId];
  }

  static removePlayer(roomCode, socketId) {
    if (!rooms[roomCode] || !rooms[roomCode].players[socketId]) return false;
    delete rooms[roomCode].players[socketId];
    return true;
  }

  static updatePlayerStatus(roomCode, socketId: string, status: Partial<Player>) {
    if (!rooms[roomCode] || !rooms[roomCode].players[socketId]) return false;
    rooms[roomCode].players[socketId] = { ...rooms[roomCode].players[socketId], ...status };
    return rooms[roomCode].players[socketId];
  }

  static setAdminId(roomCode, socketId) {
    if (!rooms[roomCode]) return false;
    rooms[roomCode].adminId = socketId;
    return true;
  }

  static setPaused(roomCode, isPaused) {
    if (!rooms[roomCode]) return false;
    rooms[roomCode].paused = isPaused;
    return true;
  }

  // Modifier resetBuzz/clearBuzz pour correspondre à l'usage dans buzzHandlers.js
  static resetBuzz(roomCode) { // Appelé par clearBuzz
    if (!rooms[roomCode]) return false;
    const room = rooms[roomCode];
    room.firstBuzz = null; // Réinitialise qui a buzzé en premier
    room.lastBuzz = null; // Réinitialise les infos du dernier buzz traité
    // Ne réinitialise PAS l'état buzzed des joueurs ici, c'est fait dans handleResetBuzzer
    return true;
  }

  static clearBuzz(roomCode) { // Utilisé dans handleResetBuzzer
    return this.resetBuzz(roomCode);
  }

  // Garder setFirstBuzz et setLastBuzz tels quels car utilisés dans buzzHandlers
  static setFirstBuzz(roomCode, socketId) {
    if (!rooms[roomCode]) return false;
    delete rooms[roomCode].lastJudgment;
    rooms[roomCode].firstBuzz = socketId;
    return true;
  }

  static setLastBuzz(roomCode, buzzData) { // Utilisé dans processBuzzers
    if (!rooms[roomCode]) return false;
    rooms[roomCode].lastBuzz = buzzData;
    return true;
  }

  // --- Méthodes ajoutées pour Spotify et logique générique ---

  /**
   * Met à jour l'état trouvé de la piste/question de manière générique
   * @param {string} roomCode
   * @param {boolean} artistFound
   * @param {boolean} titleFound
   */
  static updateTrackFoundStatus(roomCode, artistFound, titleFound) {
    const room = this.get(roomCode);
    if (!room) return false;

    if (room.artistFound !== artistFound || room.titleFound !== titleFound) delete room.lastJudgment;
    room.artistFound = artistFound;
    room.titleFound = titleFound;

    const roomType = room.options?.roomType || 'Standard';
    room.trackIsFullyFound = (roomType === 'Standard' && (room.artistFound || room.titleFound)) ||
                             (roomType === 'Titre/Artiste' && room.artistFound && room.titleFound);
    return true;
  }

  /**
   * Réinitialise l'état pour une nouvelle piste/question (générique)
   * @param {string} roomCode
   * @param {object | null} newQuestionInfo - Peut être null pour une question manuelle
   */
  static resetQuestionState(roomCode, newQuestionInfo = null) {
    const room = this.get(roomCode);
    if (!room) return false;

    delete room.lastJudgment;
    room.currentTrack = newQuestionInfo;
    room.artistFound = false;
    room.titleFound = false;
    room.trackIsFullyFound = false;
    room.firstBuzz = null;
    room.lastBuzz = null;

    // Réinitialiser l'état buzzed de tous les joueurs ; une pénalité ne survit pas à la question
    Object.values(room.players).forEach(p => {
      p.buzzed = false;
      delete p.penalty;
    });
    return true;
  }

  /**
   * Réinitialise l'état musical pour une nouvelle piste
   * @param {string} roomCode 
   * @param {object|null} newTrack - Nouvelle piste ou null
   * @returns {boolean}
   */
  static resetMusicTrack(roomCode, newTrack: Track | null = null) {
    const room = this.get(roomCode);
    if (!room) return false;
    
    // Mettre à jour la piste actuelle
    delete room.lastJudgment;
    room.currentTrack = newTrack;
    
    // ✅ Stocker le timestamp du changement pour le délai de 3 secondes
    room.trackChangedAt = Date.now();
    
    // Réinitialiser les états de découverte
    room.artistFound = false;
    room.titleFound = false;
    room.trackIsFullyFound = false;
    
    // Réinitialiser les buzzers
    room.firstBuzz = null;
    room.lastBuzz = null;
    
    // Réinitialiser l'état buzzed de tous les joueurs ; une pénalité ne survit pas à la piste
    Object.values(room.players).forEach(player => {
      if (player.buzzed) {
        player.buzzed = false;
      }
      delete player.penalty;
    });
    
    return true;
  }

  /**
   * Piste telle que les joueurs et la vue spectateur ont le droit de la voir : rien qui donne une
   * réponse pas encore trouvée, id compris (il mène au morceau).
   */
  static getPublicTrack(roomCode): Track | null {
    const room = this.get(roomCode);
    // « Qui a mis ça ? » annonce lui-même ses morceaux
    if (!room?.currentTrack || room.options.whoGame) return null;
    const { artist, title, artworkUrl, playlistInfo } = room.currentTrack;
    const all = room.trackIsFullyFound;
    // Quand un mode de jeu fait chercher autre chose, le morceau est donné d'office
    const given = all || !!room.currentTrack.given;
    return {
      id: String(room.trackChangedAt),
      artist: given || room.artistFound ? artist : undefined,
      title: given || room.titleFound ? title : undefined,
      artworkUrl: given ? artworkUrl : undefined,
      // L'id de la playlist et la position désigneraient le morceau
      playlistInfo: playlistInfo && { ...playlistInfo, id: undefined },
    };
  }

  /**
   * Retourne un état simplifié de la salle pour l'envoi au client.
   * @param {string} roomCode
   * @param {boolean} forAdmin - l'admin seul reçoit la piste complète
   * @returns {object | null}
   */
  static getClientState(roomCode, forAdmin = false) {
    const room = this.get(roomCode);
    if (!room) return null;
    
    // ✅ Calculer le délai restant depuis le changement de track (pour Spotify)
    const TRACK_CHANGE_DELAY = 3000; // 3 secondes
    let trackChangeDelayRemaining = 0;
    
    if (room.trackChangedAt && roomMusicProviderId(room.options) && !room.options.whoGame) {
      const timeSinceChange = Date.now() - room.trackChangedAt;
      trackChangeDelayRemaining = Math.max(0, TRACK_CHANGE_DELAY - timeSinceChange);
    }
    
    return {
      options: room.options,
      paused: room.paused,
      players: room.players,
      adminPresent: !!Object.values(room.players).find(p => p.isAdmin && !p.disconnected),
      // --- Champs Buzz ---
      firstBuzzPlayer: room.players[room.firstBuzz]?.pseudo || null, // Envoyer pseudo basé sur firstBuzz (socketId)
      // lastBuzz: room.lastBuzz, // Envoyer si le client en a besoin
      // --- Champs Spotify ---
      currentTrack: forAdmin ? room.currentTrack : this.getPublicTrack(roomCode),
      ...(forAdmin && { undoJudgmentId: room.lastJudgment?.id }),
      artistFound: room.artistFound,
      titleFound: room.titleFound,
      trackChangeDelayRemaining, // ✅ Délai restant pour les nouveaux arrivants
      // trackIsFullyFound: room.trackIsFullyFound, // Le client le recalcule ? Non, envoyons-le.
    };
  }
  // --- Fin Méthodes ajoutées ---

  // ✅ SYNCHRONISATION : Méthodes pour gérer l'état de jugement
  static setJudgmentInProgress(roomCode, inProgress) {
    if (!rooms[roomCode]) return false;
    rooms[roomCode].judgmentInProgress = inProgress;
    return true;
  }

  static isJudgmentInProgress(roomCode) {
    return rooms[roomCode]?.judgmentInProgress || false;
  }

  // --- Méthodes de persistence Redis ---

  /**
   * Sérialise l'état d'une room pour Redis (backup uniquement)
   * @param {string} roomCode
   * @returns {object|null} État sérialisable de la room
   */
  static toRedis(roomCode) {
    const room = this.get(roomCode);
    if (!room) return null;

    return {
      code: room.code,
      options: room.options,
      players: Object.values(room.players).map(p => ({
        pseudo: p.pseudo,
        score: p.score,
        isAdmin: p.isAdmin
      })),
      paused: room.paused,
      lastUpdated: Date.now()
    };
  }

  /**
   * Persiste l'état d'une room dans Redis avec TTL 24h
   * @param {string} roomCode
   * @returns {Promise<boolean>} Succès de l'opération
   */
  static async persistToRedis(roomCode) {
    const RedisService = require('../services/redisService');
    const logger = require('../utils/logger');
    const { client: redisClient } = require('../config/db');

    const data = this.toRedis(roomCode);
    if (!data) {
      logger.warn('ROOM_PERSIST', `Impossible de sérialiser la room ${roomCode}`);
      return false;
    }

    try {
      const success = await RedisService.set(`room:${roomCode}`, data);
      if (success && redisClient.isOpen) {
        // Ajouter un TTL de 24h (86400 secondes)
        await redisClient.expire(`room:${roomCode}`, 86400);
      }
      return success;
    } catch (error) {
      logger.error('ROOM_PERSIST', `Erreur lors de la persistence de ${roomCode}`, error);
      return false;
    }
  }

  /**
   * Restaure une room depuis Redis
   * @param {string} roomCode
   * @param {object} data Données Redis désérialisées
   * @returns {object|null} Room restaurée
   */
  static fromRedis(roomCode, data: SavedRoom) {
    if (!data || !data.code) return null;

    // Recréer la structure de room en mémoire
    rooms[roomCode] = {
      code: data.code,
      adminId: null, // Sera réattribué lors de la reconnexion
      players: Object.create(null), // Sera reconstruit lors des reconnexions
      paused: data.paused || true,
      firstBuzz: null,
      lastBuzz: null,
      judgmentInProgress: false,
      options: data.options || defaultRoomOptions,
      currentTrack: null,
      artistFound: false,
      titleFound: false,
      trackIsFullyFound: false,
      spotifyConnected: false,
      // Garder les joueurs persistés pour réconciliation lors du join
      _persistedPlayers: data.players || []
    };

    return rooms[roomCode];
  }

  // --- Fin Méthodes de persistence Redis ---
}

export = {
  Room,
  defaultRoomOptions, // Exporter les options par défaut
  // Ne pas exporter buzzerGracePeriods ici, c'est géré dans buzzHandlers.js
};
