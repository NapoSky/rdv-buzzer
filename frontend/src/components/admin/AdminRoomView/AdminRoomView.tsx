import type { Players, RoomOptions, Track } from '../../../types/game';
// src/components/admin/AdminRoomView/AdminRoomView.js
import React, { useState, useEffect, useRef, useContext, useCallback, useEffectEvent, useMemo } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import { AdminAuthContext } from '../../../contexts/AdminAuthContext';
import Button from '../../ui/Button';
import { cn } from '../../ui/cn';
import { roomMusicProviderId, subscribeToTrackChanges } from '../../../services/music/roomMusic';
import { isConnectableProvider, musicProviders } from '../../../services/music/providers';
import { useRoomMusic } from '../../../hooks/useRoomMusic';
import { youtubeProviderId } from '../../../services/music/youtube';
import YouTubePanel from '../YouTubePanel/YouTubePanel';
import MusicMenu from '../MusicMenu/MusicMenu';
import MusicControls from '../MusicControls/MusicControls';
import LyricsRoundBar from '../LyricsRoundBar/LyricsRoundBar';
import { useLyricsRound, useWhoRound, useYearRound } from '../../../hooks/useGameRound';
import WhoRoundBar from '../WhoRoundBar/WhoRoundBar';
import YearRoundBar from '../YearRoundBar/YearRoundBar';
import { useSilentTransition } from '../../../hooks/useSilentTransition';
import { useNotification } from '../../../contexts/NotificationContext';
import { getSocket, createRoom, joinRoom, on, off, resetBuzzer, togglePause, kickPlayer, closeRoom, judgeResponse, adjustScore, forceShowTitle, forceShowArtist, forceHideTitle, forceHideArtist } from '../../../services/socket/socketService';
import { ExclamationTriangleIcon, CheckIcon } from '@radix-ui/react-icons'; 

// Import des composants modaux
import { adminToken } from '../../../services/adminSession';
import CloseRoomModal from '../../shared/modals/admin/CloseRoomModal';
import PostCloseModal from '../../shared/modals/admin/PostCloseModal';
import KickPlayerModal from '../../shared/modals/admin/KickPlayerModal';
import MusicConnectionModal from '../../shared/modals/admin/MusicConnectionModal';
import BuzzReceivedModal from '../../shared/modals/admin/BuzzReceivedModal';
import UpdateScoreModal from '../../shared/modals/admin/UpdateScoreModal';
// Import des SVG

// Définir les options par défaut au cas où elles ne seraient pas passées
const DEFAULT_ROOM_OPTIONS: RoomOptions = {
  roomType: 'Titre/Artiste',
  pointsCorrect: 10,
  pointsWrong: 9,
  penaltyDelay: 5,
  correctAnswerDelay: 1,
  saveRoom: true,
};

const NEXT_TRACK_TIMEOUT_MS = 8_000;
const sortButton = 'tw:max-md:px-3 tw:short:py-2.5';

const cell = 'tw:border-0 tw:border-b tw:border-solid tw:border-[#dee2e6] tw:px-4 tw:py-[0.65rem] tw:align-middle tw:max-[993px]:px-3 tw:max-[993px]:py-[0.55rem] tw:max-md:px-2 tw:max-md:py-[0.45rem] tw:max-[481px]:px-[0.3rem] tw:max-[481px]:py-[0.35rem] tw:short:py-[0.35rem] tw:dark:border-white/20';
const headCell = cn(cell, 'tw:sticky tw:top-0 tw:z-10 tw:border-t tw:bg-white tw:text-left tw:font-semibold tw:uppercase tw:dark:bg-[#222d40]');
// La colonne pseudo prend 40 % du tableau ; les points de suspension n'apparaissent qu'au-delà
const pseudoCell = 'tw:w-2/5 tw:max-w-[180px] tw:truncate tw:max-[993px]:max-w-[140px] tw:max-md:max-w-[100px] tw:max-[481px]:max-w-[80px]';
const statusIcon = 'tw:inline-flex tw:size-7 tw:items-center tw:justify-center tw:rounded-full tw:align-middle tw:max-[993px]:size-[26px] tw:max-md:size-6 tw:max-[481px]:size-[22px]';
// Les +10 / -9 gardent leurs dimensions propres à chaque largeur, d'où les `!` sur les tailles du composant
const scoreButton = 'tw:h-[27.5px] tw:min-w-[38px] tw:px-[11.2px]! tw:py-0! tw:text-[13.6px]! tw:max-[993px]:h-[25px] tw:max-[993px]:min-w-8 tw:max-[993px]:px-[9.6px]! tw:max-[993px]:text-[12.8px]! tw:max-md:h-[26px] tw:max-md:w-[43px] tw:max-md:px-[7.2px]! tw:max-md:text-xs! tw:min-[590px]:max-[683px]:w-[70px]! tw:max-[481px]:h-6 tw:max-[481px]:w-auto tw:max-[481px]:min-w-[26px] tw:max-[481px]:text-[11.2px]!';

const bottomBar = 'tw:sticky tw:bottom-0 tw:z-10 tw:flex tw:shrink-0 tw:justify-center tw:gap-4 tw:border-0 tw:border-solid tw:border-black/5 tw:bg-white tw:max-[993px]:gap-2 tw:short:gap-2 tw:dark:border-brand-neon/10 tw:dark:bg-surface-dark/80';
const actionButton = 'tw:h-[100px] tw:w-[150px] tw:px-2! tw:shadow-md tw:max-md:min-w-0 tw:max-md:px-1! tw:min-[590px]:max-[683px]:w-[105px] tw:max-[481px]:h-[60px] tw:max-[481px]:w-auto tw:max-[481px]:flex-1 tw:max-[481px]:text-[0.8rem] tw:short:h-12 tw:short:p-1! tw:short:text-[0.8rem] tw:short:leading-[1.15]';
const fluidTitle = 'tw:font-medium tw:leading-[1.2] tw:text-[length:min(1.75rem,calc(1.3rem+0.6vw))]';

function AdminRoomView() {
  const { isOperator, logout } = useContext(AdminAuthContext);
  const navigate = useNavigate();

  // Le serveur a refusé le jeton (expiré, ou mot de passe changé) : retour à la connexion
  const leaveIfLoggedOut = () => {
    if (adminToken()) return false;
    logout();
    alert('Votre session administrateur a expiré, reconnectez-vous.');
    navigate('/');
    return true;
  };
  const [searchParams] = useSearchParams();
  // Utiliser useLocation pour obtenir l'état de navigation
  const location = useLocation();
  const urlRoomCode = searchParams.get('roomCode');
  const forceOwnership = searchParams.get('forceOwnership') === 'true';

  // État pour stocker les options de la salle
  const [currentRoomOptions, setCurrentRoomOptions] = useState<RoomOptions>(() => {
    // Initialiser uniquement avec les défauts
    const options: RoomOptions = location.state?.roomOptions || DEFAULT_ROOM_OPTIONS;
    return isOperator() ? { ...options, saveRoom: false } : options;
  });

  const [roomCode, setRoomCode] = useState(urlRoomCode || '');
  const [players, setPlayers] = useState<Players>({});
  const [paused, setPaused] = useState(false);
  const [scoreUpdates, setScoreUpdates] = useState({});
  const [buzzedPlayer, setBuzzedPlayer] = useState(null);
  const [undoJudgmentId, setUndoJudgmentId] = useState<string>();
  const [undoPending, setUndoPending] = useState(false);
  const judgmentPlayback = useRef<Promise<unknown>>(undefined);
  // ✅ AJOUT : Référence pour forcer l'affichage de la modal
  const forceModalRef = useRef(null);
  const isModalForcedRef = useRef(false);
  const [isProcessingJudgment, setIsProcessingJudgment] = useState(false); // ✅ NOUVEAU
  const [showKickList, setShowKickList] = useState(false);
  const [showUpdateScoreList, setShowUpdateScoreList] = useState(false);
  const [showCloseRoomModal, setShowCloseRoomModal] = useState(false);
  const [showPostCloseModal, setShowPostCloseModal] = useState(false);
  const [closeStatus, setCloseStatus] = useState<{ roomClosed: boolean; dataSaved: boolean; saveRequested?: boolean }>({ roomClosed: false, dataSaved: false });
  const [sortDescending, setSortDescending] = useState(true);
  const [sortByScore, setSortByScore] = useState(true);
  const clearBuzzTimeoutRef = useRef(null); // ✅ RÉFÉRENCE pour annuler les timeouts
  const lastProcessedBuzzRef = useRef(null); // ✅ RÉFÉRENCE pour éviter le spam de buzz
  const [showMusicConnectionModal, setShowMusicConnectionModal] = useState(false);
  useEffect(() => {
    // The judgment modal must not be covered.
    if (buzzedPlayer) setShowMusicConnectionModal(false);
  }, [buzzedPlayer]);
  const [isCreatingRoom, setIsCreatingRoom] = useState(false);
  const [isConnectedToRoom, setIsConnectedToRoom] = useState(false);
  const { provider, status, refreshStatus } = useRoomMusic(isConnectedToRoom ? roomCode : '', roomMusicProviderId(currentRoomOptions));
  const musicConnected = status.connected;
  // Providers without an account (YouTube) have their own modal instead of the connection one.
  const connectableProvider = isConnectableProvider(provider) ? provider : undefined;
  const youtubeActive = roomMusicProviderId(currentRoomOptions) === youtubeProviderId;
  const activeMusicId = youtubeActive ? youtubeProviderId : musicConnected ? provider.id : null;
  const [youtubeOpen, setYoutubeOpen] = useState(false);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const { error: notifyError } = useNotification();

  const runMusicCommand = async (command: (roomCode: string) => Promise<unknown>, playingAfter?: boolean) => {
    const result = await command(roomCode) as { success?: boolean; message?: string; error?: string } | undefined;
    if (result?.success === false) {
      notifyError(result.message || result.error || 'Commande musicale refusée');
    } else if (!youtubeActive && playingAfter !== undefined) {
      // The YouTube player reports its own state; Spotify is only polled.
      setMusicPlaying(playingAfter);
    }
  };
  const { silence, restore } = useSilentTransition(provider, roomCode, runMusicCommand);
  const initializationAttempted = useRef(false);
  const joinedSocketId = useRef<string | undefined>(undefined);
  const joiningRoom = useRef(false);
  const [foundArtist, setFoundArtist] = useState(false);
  const [foundTitle, setFoundTitle] = useState(false);
  const [currentTrackInfo, setCurrentTrackInfo] = useState<Track | null>(null);
  const lyricsRound = useLyricsRound(getSocket());
  const yearRound = useYearRound(getSocket());
  const whoRound = useWhoRound(getSocket());
  const askWho = (event: string, data = {}) =>
    getSocket().emit(event, { roomCode, ...data }, ({ error }: { error?: string }) => error && notifyError(error));
  const whoNext = () => askWho('who_next', { phase: whoRound?.phase, number: whoRound?.number });
  const placesTracks = !!(currentRoomOptions.yearGame
    || (currentRoomOptions.lyricsGame && !paused && lyricsRound?.phase !== 'listening'));
  const [nextStatus, setNextStatus] = useState<{ pending: boolean; message?: string }>();
  const nextAttempt = useRef<{ track: Track | null; pending: boolean; timer?: ReturnType<typeof setTimeout> }>(null);

  useEffect(() => {
    setNextStatus(undefined);
    return () => {
      clearTimeout(nextAttempt.current?.timer);
      nextAttempt.current = null;
    };
  }, [roomCode, provider]);

  const confirmNextTrack = (track: Track | null) => {
    const attempt = nextAttempt.current;
    if (!attempt || !track) return;
    if (track.id === attempt.track?.id && track.playlistInfo?.id === attempt.track?.playlistInfo?.id
        && track.playlistInfo?.position === attempt.track?.playlistInfo?.position) return;
    clearTimeout(attempt.timer);
    nextAttempt.current = null;
    setNextStatus(undefined);
  };

  const nextTrack = async () => {
    if (!provider || nextAttempt.current?.pending) return;
    const attempt: NonNullable<typeof nextAttempt.current> = { track: currentTrackInfo, pending: true };
    nextAttempt.current = attempt;
    setNextStatus({ pending: true });
    const fail = (message: string) => {
      if (nextAttempt.current !== attempt) return;
      attempt.pending = false;
      setNextStatus({ pending: false, message });
      if (placesTracks) void restore();
    };

    try {
      if (!musicConnected && !await refreshStatus()) return fail('Le lecteur est déconnecté.');
      if (nextAttempt.current !== attempt) return;
      if (placesTracks) await silence();
      if (nextAttempt.current !== attempt) return;
      const result = await provider.next(roomCode) as { success?: boolean; message?: string } | undefined;
      if (nextAttempt.current !== attempt) return;
      if (result?.success === false) return fail(result.message || 'Le lecteur a refusé le changement de piste.');
      attempt.timer = setTimeout(() => fail('La piste suivante n’a pas démarré.'), NEXT_TRACK_TIMEOUT_MS);
    } catch (error) {
      console.error('Erreur lors du changement de piste', error);
      fail('Le changement de piste a échoué.');
    }
  };
  const lyricsCutCommand = useRef<Promise<void>>(undefined);
  const requestNextTrack = () => {
    if (currentRoomOptions.whoGame) return whoNext();
    if (nextAttempt.current?.pending) return;
    if (currentRoomOptions.yearGame && yearRound?.phase === 'revealed') {
      getSocket().emit('year_next', { roomCode, roundId: yearRound.id });
    } else {
      void nextTrack();
    }
  };
  // Coupée avant la ligne à deviner, la musique ne reprend qu'une fois celle-ci trouvée
  const lyricsCut = !!currentRoomOptions.lyricsGame && lyricsRound?.phase === 'cut' && !foundArtist && !foundTitle;

  // Fonction pour créer une nouvelle salle
  const handleCreateRoom = async () => {
    try {
      // Attendez que la socket soit bien connectée avant de créer une salle
      const socket = getSocket();
      if (!socket.connected) {
        await new Promise<void>(resolve => {
          const onConnect = () => {
            socket.off('connect', onConnect);
            resolve();
          };
          socket.on('connect', onConnect);
          // Timeout de sécurité
          setTimeout(resolve, 300);
        });
      }
      
      const response = await createRoom(currentRoomOptions); // Passer les options ici
      if (response && response.roomCode) {
        const createdRoom = response.roomCode;
        
        const joinResponse = await joinRoom(createdRoom, 'Admin', true);
        if (joinResponse.error) {
          alert(joinResponse.error);
        } else {
          // Mettre à jour l'URL sans recharger le composant
          window.history.replaceState(null, '', `/admin-room?roomCode=${createdRoom}`);
          joinedSocketId.current = getSocket().id;
          setIsConnectedToRoom(true);
          setRoomCode(createdRoom);
        }
      } else {
        alert("Erreur: Impossible de créer une salle");
      }
    } catch (error) {
      console.error("Erreur lors de la création de salle:", error);
      if (!leaveIfLoggedOut()) alert("Erreur de connexion au serveur");
    }
  };

  // Fonction pour rejoindre une salle existante
  const handleJoinExistingRoom = async (reconnecting = false) => {
    if (!roomCode || joiningRoom.current) return;
    joiningRoom.current = true;

    try {
      // ---> MODIFICATION ICI <---
      // Toujours forcer la prise de contrôle lors de la jointure en tant qu'admin.
      const joinResponse = await joinRoom(roomCode, 'Admin', true, !reconnecting);
      // --------------------------
      if (joinResponse.error) {
        alert(joinResponse.error);
        setIsConnectedToRoom(false); // Réinitialiser en cas d'erreur
      } else {
        joinedSocketId.current = getSocket().id;
        setIsConnectedToRoom(true);
        setPaused(joinResponse.paused);
        if (joinResponse.players) setPlayers(joinResponse.players);
        setCurrentTrackInfo(joinResponse.currentTrack || null);
        confirmNextTrack(joinResponse.currentTrack);
        setUndoJudgmentId(joinResponse.undoJudgmentId);
        if (reconnecting) {
          clearTimeout(clearBuzzTimeoutRef.current);
          forceModalRef.current = null;
          isModalForcedRef.current = false;
          lastProcessedBuzzRef.current = null;
          setIsProcessingJudgment(false);
          setBuzzedPlayer(null);
          setFoundArtist(!!joinResponse.artistFound);
          setFoundTitle(!!joinResponse.titleFound);
        }
// !! IMPORTANT !! : Le backend devrait renvoyer les options de la salle
        // lors du join pour les récupérer en cas de reconnexion ou accès direct.
        if (joinResponse.options) {
           setCurrentRoomOptions(joinResponse.options);
           console.log("Options de salle récupérées du serveur :", joinResponse.options);
        } else {
// Fallback si le backend ne renvoie pas encore les options
           console.warn("Les options de la salle n'ont pas été récupérées du serveur lors de la jointure. Utilisation des options par défaut.");
           setCurrentRoomOptions(DEFAULT_ROOM_OPTIONS);
        }
        
        // ✅ RESTAURATION DU BUZZ : Vérifier si un joueur attend un jugement
        // (le drapeau `buzzed` des joueurs désigne aussi les pénalités en cours)
        if (joinResponse.players) {
          const buzzedPlayerId = Object.keys(joinResponse.players).find(
            id => joinResponse.players[id].pseudo === joinResponse.firstBuzzPlayer && !joinResponse.players[id].isAdmin
          );
          
          if (buzzedPlayerId) {
            const buzzedPlayerData = joinResponse.players[buzzedPlayerId];
            console.log("[AdminRoomView] 🔔 Restauration du buzz lors de la jointure:", {
              playerId: buzzedPlayerId,
              pseudo: buzzedPlayerData.pseudo
            });
            
            // Restaurer l'état du buzz pour afficher la modale
            const restoredBuzzedPlayer = {
              pseudo: buzzedPlayerData.pseudo,
              playerId: buzzedPlayerId
            };
            
            setBuzzedPlayer(restoredBuzzedPlayer);
            forceModalRef.current = restoredBuzzedPlayer;
            isModalForcedRef.current = true;
            
            // ✅ PAUSE SPOTIFY : Si Spotify est actif, mettre en pause
            // L'admin n'était pas là quand le buzz s'est produit, donc la musique continue
            // Il faut la couper maintenant pour permettre le jugement
            (async () => {
              try {
                const roomProvider = musicProviders.get(roomMusicProviderId(joinResponse.options) ?? '');
                if (roomProvider && (await roomProvider.status(roomCode)).connected) {
                  await roomProvider.pause(roomCode);
                  console.log("[AdminRoomView] 🎵 Lecture mise en pause après restauration du buzz");
                }
              } catch (error) {
                console.error('[AdminRoomView] Erreur de mise en pause de la lecture lors de la restauration:', error);
              }
            })();
          }
        }
      }
    } catch (error) {
      console.error("Erreur lors de la jointure de salle:", error);
      setIsConnectedToRoom(false); // Réinitialiser en cas d'erreur
      leaveIfLoggedOut();
    } finally {
      joiningRoom.current = false;
    }
  };

  // Effect Events pour les handlers socket (React 19.2)
  const onUpdatePlayers = useEffectEvent((newPlayers) => {
    setPlayers(newPlayers);
  });
  
  const onGamePaused = useEffectEvent((data) => {
    console.log("[AdminRoomView] Événement game_paused reçu:", data);
    const pausedState = data.paused;
    console.log("[AdminRoomView] État pause mis à jour:", pausedState);
    setPaused(pausedState);
  });
  
  const onRoomClosed = useEffectEvent(() => {
    setCloseStatus({ roomClosed: true, dataSaved: true });
    setShowPostCloseModal(true);
  });
  
  const onBuzzed = useEffectEvent(async (data) => {
    console.log("[AdminRoomView] 🚨 ÉVÉNEMENT BUZZED REÇU 🚨:", {
      data,
      dataType: typeof data,
      dataKeys: Object.keys(data || {}),
      currentBuzzedPlayer: buzzedPlayer,
      isProcessingJudgment,
      timestamp: Date.now()
    });
    
    if (!data || !data.buzzedBy) {
      console.error("[AdminRoomView] ❌ Données d'événement buzzed invalides:", data);
      return;
    }
    
    setUndoJudgmentId(undefined);
    const restored = data.restored === true;
    if (restored) {
      lastProcessedBuzzRef.current = null;
      setIsProcessingJudgment(false);
    }

    // ✅ PROTECTION 1 : Bloquer pendant jugement pour éviter remplacement de modal
    // L'admin doit finir son jugement avant qu'un nouveau buzz puisse s'afficher
    // Le backend émettra 'reset_buzzer' après jugement, ce qui débloquera
    if (!restored && isProcessingJudgment) {
      console.log("[AdminRoomView] 🚫 Buzz mis en attente - jugement en cours:", {
        buzzEnCours: buzzedPlayer?.pseudo,
        nouveauBuzz: data.buzzedBy,
        reason: "Attente de reset_buzzer après jugement"
      });
      // STOCKER le buzz en attente au lieu de l'ignorer
      forceModalRef.current = { pseudo: data.buzzedBy, playerId: data.playerId, pending: true };
      return;
    }
    
    // ✅ PROTECTION 2 : Si modal déjà affichée sans jugement en cours
    // L'admin n'a pas encore cliqué → STOCKER pour afficher après son action
    // (Évite de remplacer la modal pendant que l'admin la regarde)
    if (!restored && buzzedPlayer && !isProcessingJudgment) {
      console.log("[AdminRoomView] 🚫 Buzz mis en attente - modal déjà affichée:", {
        lockedPlayer: buzzedPlayer.pseudo,
        newPlayer: data.buzzedBy,
        reason: "Attente de l'action admin sur modal actuelle"
      });
      // STOCKER au lieu d'ignorer pour ne pas perdre le buzz
      forceModalRef.current = { pseudo: data.buzzedBy, playerId: data.playerId, pending: true };
      return;
    }
    
    // ⚠️ PROTECTION ANTISPAM : Éviter les doublons réseau (100ms)
    const buzzKey = `${data.playerId}-${data.buzzedBy}`;
    const now = Date.now();
    if (lastProcessedBuzzRef.current && 
        lastProcessedBuzzRef.current.key === buzzKey && 
        (now - lastProcessedBuzzRef.current.timestamp) < 100) {
      console.log("[AdminRoomView] 🚫 Buzz spam ignoré (doublon réseau):", { 
        player: data.buzzedBy, 
        deltaTime: now - lastProcessedBuzzRef.current.timestamp 
      });
      return;
    }
    
    if (!restored) lastProcessedBuzzRef.current = { key: buzzKey, timestamp: now };
    
    if (clearBuzzTimeoutRef.current) {
      console.log("[AdminRoomView] 🛑 Annulation timeout précédent");
      clearTimeout(clearBuzzTimeoutRef.current);
      clearBuzzTimeoutRef.current = null;
    }
    
    const newBuzzedPlayer = { pseudo: data.buzzedBy, playerId: data.playerId };
    
    forceModalRef.current = newBuzzedPlayer;
    isModalForcedRef.current = true;
    
    setBuzzedPlayer(null);
    setTimeout(() => {
      setBuzzedPlayer(newBuzzedPlayer);
      console.log("[AdminRoomView] ✅ Buzz player défini:", newBuzzedPlayer);
    }, 1);
    
    const previousPlayback = judgmentPlayback.current;
    const pauseForBuzz = async () => {
      try {
        if (restored) await previousPlayback?.catch(() => {});
        const currentlyConnected = await refreshStatus();
        if (currentlyConnected && (!lyricsCut || restored) && forceModalRef.current === newBuzzedPlayer) {
          await provider?.pause(roomCode);
        }
      } catch (error) {
        console.error('Erreur de mise en pause de la lecture:', error);
      }
    };
    const pause = pauseForBuzz();
    if (restored) judgmentPlayback.current = pause;
    await pause;
    
    try {
      if (navigator.vibrate) navigator.vibrate(300);
    } catch (error) {
      console.error('Erreur effets sonores:', error);
    }
  });
  
  const onConnect = useEffectEvent(() => {
    if (!closeStatus.roomClosed && roomCode && joinedSocketId.current !== getSocket().id) {
      void handleJoinExistingRoom(!!joinedSocketId.current);
    }
  });

  const onPlayerKicked = useEffectEvent((data) => {
    console.log('Joueur kické:', data);
    if (data.playerId) {
      setPlayers(prev => {
        const updatedPlayers = {...prev};
        delete updatedPlayers[data.playerId];
        return updatedPlayers;
      });
    }
  });

  const onRoomOptionsUpdated = useEffectEvent((options) => {
    console.log("[AdminRoomView] Événement room_options_updated REÇU (stringifié):", JSON.stringify(options));
    if (options) {
      console.log("[AdminRoomView] AVANT setCurrentRoomOptions, options reçu:", JSON.stringify(options));
      setCurrentRoomOptions(options);
    } else {
      console.warn("[AdminRoomView] Événement room_options_updated reçu avec payload vide ou falsy.");
    }
  });

  const onMusicTrackChanged = useEffectEvent((data) => {
    const newTrack = data.track || data.newTrack || null;
    confirmNextTrack(newTrack);
    setUndoJudgmentId(undefined);
    setCurrentTrackInfo(newTrack);
    
    if (isProcessingJudgment) {
      console.log('[AdminRoomView] Changement de piste ignoré - jugement en cours');
      return;
    }
    
    if (buzzedPlayer && lastProcessedBuzzRef.current && 
        (Date.now() - lastProcessedBuzzRef.current.timestamp) < 2000) {
      console.log('[AdminRoomView] Changement de piste ignoré - buzz récent actif');
      return;
    }
    
    setFoundArtist(false);
    setFoundTitle(false);
    setBuzzedPlayer(null);
    
    console.log('[AdminRoomView] Changement de piste détecté', {
      track: newTrack ? `${newTrack.artist} - ${newTrack.title}` : 'Aucune',
      hasPlaylist: !!(newTrack?.playlistInfo),
      position: newTrack?.playlistInfo ? `${newTrack.playlistInfo.position}/${newTrack.playlistInfo.total}` : 'N/A'
    });
  });

  const onJudgeAnswerUpdate = useEffectEvent((data) => {
    if (data && data.artistFound !== undefined && data.titleFound !== undefined) {
      setUndoJudgmentId(data.undoJudgmentId);
      console.log(`[AdminRoomView] Mise à jour locale via judge_answer: artist=${data.artistFound}, title=${data.titleFound}`);
      setFoundArtist(data.artistFound);
      setFoundTitle(data.titleFound);
    }
  });

  const onNextQuestion = useEffectEvent(() => {
    console.log("[AdminRoomView] Question suivante - réinitialisation des états");
    setUndoJudgmentId(undefined);
    
    if (isProcessingJudgment) {
      console.log('[AdminRoomView] Question suivante ignorée - jugement en cours');
      return;
    }
    
    if (buzzedPlayer && lastProcessedBuzzRef.current && 
        (Date.now() - lastProcessedBuzzRef.current.timestamp) < 2000) {
      console.log('[AdminRoomView] Question suivante ignorée - buzz récent actif');
      return;
    }
    
    setFoundArtist(false);
    setFoundTitle(false);
    setBuzzedPlayer(null);
    setIsProcessingJudgment(false);
    
    lastProcessedBuzzRef.current = null;
    if (clearBuzzTimeoutRef.current) {
      clearTimeout(clearBuzzTimeoutRef.current);
      clearBuzzTimeoutRef.current = null;
    }
  });

  const onResetBuzzer = useEffectEvent(() => {
    console.log("[AdminRoomView] 🔄 reset_buzzer reçu");
    
    // ✅ DÉBLOQUER le traitement du jugement
    setIsProcessingJudgment(false);
    console.log("[AdminRoomView] Fin traitement pass/annulation");
    
    // ✅ Nettoyer la protection anti-spam
    lastProcessedBuzzRef.current = null;
    
    // Vérifier s'il y a un buzz en attente (stocké pendant isProcessingJudgment)
    if (forceModalRef.current?.pending) {
      console.log("[AdminRoomView] ✅ Traitement du buzz en attente:", forceModalRef.current);
      
      const pendingBuzz = { ...forceModalRef.current };
      // Retirer le flag pending
      delete pendingBuzz.pending;
      
      // Afficher le buzz qui était en attente
      forceModalRef.current = pendingBuzz;
      isModalForcedRef.current = true;
      
      setBuzzedPlayer(null);
      setTimeout(() => {
        setBuzzedPlayer(pendingBuzz);
        console.log("[AdminRoomView] ✅ Buzz en attente affiché:", pendingBuzz);
        
        // Mettre en pause Spotify pour ce nouveau buzz
        refreshStatus().then(async (connected) => {
          if (connected) {
            await provider?.pause(roomCode);
          }
        }).catch(err => console.error('Erreur de mise en pause de la lecture pour buzz en attente:', err));
      }, 1);
    } else {
      // Pas de buzz en attente, nettoyer complètement
      console.log("[AdminRoomView] Aucun buzz en attente, nettoyage complet");
      forceModalRef.current = null;
      isModalForcedRef.current = false;
    }
  });

  const onLyricsCut = useEffectEvent(() => {
    if (musicConnected) {
      lyricsCutCommand.current = runMusicCommand(provider.pause, false).catch(error => {
        console.error('Erreur lors de la coupure des paroles :', error);
      });
    }
  });

  const onLyricsContinue = useEffectEvent(async ({ resume }: { resume: boolean }) => {
    if (resume) {
      forceModalRef.current = null;
      isModalForcedRef.current = false;
      setBuzzedPlayer(null);
      await lyricsCutCommand.current;
    }
    if (!musicConnected) return;
    await restore();
    if (resume) await runMusicCommand(provider.play, true);
  });

  const onRoundStart = useEffectEvent(({ phase, playing }: { phase: string; playing?: boolean }) => {
    if (phase === 'loading' && musicConnected) void silence(playing);
    if (['loading', 'playing', 'listening', 'choose'].includes(phase)) setUndoJudgmentId(undefined);
  });

  const onLyricsMute = useEffectEvent(() => {
    if (musicConnected) void silence();
  });

  const onLyricsSeek = useEffectEvent(({ positionMs }: { positionMs: number }) => {
    if (musicConnected) void restore(code => provider.seek(code, positionMs));
  });

  const onLyricsReveal = useEffectEvent(() => {
    if (!foundTitle) handleLyricsReveal();
  });

  const onLyricsNext = useEffectEvent(() => {
    void nextTrack();
  });

  const onYearNext = useEffectEvent(({ roundId }: { roundId: string }) => {
    if (currentRoomOptions.yearGame && yearRound?.id === roundId) void nextTrack();
  });

  const onSpotifyStatus = useEffectEvent((data: { action: string }) => {
    if (!youtubeActive) setMusicPlaying(data.action === 'playing');
  });

  // Configuration des écouteurs d'événements
  useEffect(() => {
    console.log("[AdminRoomView] Configuration des event listeners...");

    // Abonnement aux événements (utilisation des Effect Events)
    on('update_players', onUpdatePlayers);
    on('game_paused', onGamePaused);
    on('room_closed', onRoomClosed);
    on('buzzed', onBuzzed);
    on('reset_buzzer', onResetBuzzer);
    on('connect', onConnect);
    on('player_kicked', onPlayerKicked);
    on('room_options_updated', onRoomOptionsUpdated);
    on('spotify_status', onSpotifyStatus);
    on('lyrics_cut', onLyricsCut);
    on('lyrics_continue', onLyricsContinue);
    on('lyrics_round', onRoundStart);
    on('year_round', onRoundStart);
    on('lyrics_mute', onLyricsMute);
    on('lyrics_seek', onLyricsSeek);
    on('lyrics_reveal', onLyricsReveal);
    on('lyrics_next', onLyricsNext);
    on('year_next', onYearNext);
    const stopTrackChanges = subscribeToTrackChanges(getSocket(), onMusicTrackChanged);
    on('judge_answer', onJudgeAnswerUpdate);
    on('next_question', onNextQuestion);

    // Nettoyage des abonnements
    return () => {
      off('update_players', onUpdatePlayers);
      off('game_paused', onGamePaused);
      off('room_closed', onRoomClosed);
      off('buzzed', onBuzzed);
      off('reset_buzzer', onResetBuzzer);
      off('connect', onConnect);
      off('player_kicked', onPlayerKicked);
      off('room_options_updated', onRoomOptionsUpdated); 
      off('spotify_status', onSpotifyStatus);
      off('lyrics_cut', onLyricsCut);
      off('lyrics_continue', onLyricsContinue);
      off('lyrics_round', onRoundStart);
      off('year_round', onRoundStart);
      off('lyrics_mute', onLyricsMute);
      off('lyrics_seek', onLyricsSeek);
      off('lyrics_reveal', onLyricsReveal);
      off('lyrics_next', onLyricsNext);
      off('year_next', onYearNext);
      stopTrackChanges();
      off('judge_answer', onJudgeAnswerUpdate);
      off('next_question', onNextQuestion);
    };
  }, [roomCode]);

  // Logique de création ou jointure de salle
  useEffect(() => {
    // Éviter les multiples tentatives d'initialisation
    if (initializationAttempted.current) {
      return; // Sortir immédiatement si une tentative a déjà été faite
    }
    
    // Marquer qu'une tentative d'initialisation a été faite
    initializationAttempted.current = true;
    
    const initializeRoom = async () => {
      if (isCreatingRoom) return;
      
      if (urlRoomCode) {
        if (!roomCode) {
          setRoomCode(urlRoomCode);
        }
        setIsCreatingRoom(true);
        try {
          await handleJoinExistingRoom();
        } finally {
          setIsCreatingRoom(false);
        }
      } else if (!roomCode) {
        setIsCreatingRoom(true);
        try {
          await handleCreateRoom();
        } finally {
          setIsCreatingRoom(false);
        }
      }
    };
    
    initializeRoom();
  }, []); // Dépendance vide pour que cet effet ne s'exécute qu'une fois au montage

  // Effet pour le Wake Lock - empêche l'écran de s'éteindre
  useEffect(() => {
    let wakeLock = null;
    let videoElement = null;
    let isUsingVideoWakeLock = false;
    
    // Fonction pour gérer le wake lock selon la plateforme
    const enableWakeLock = async () => {
      // Solution standard pour Chrome, Edge, etc.
      if ('wakeLock' in navigator) {
        try {
          wakeLock = await navigator.wakeLock.request('screen');
          console.log('Wake Lock activé via API standard - écran maintenu allumé pour l\'admin');
          
          // Si on utilisait précédemment la vidéo, on peut la nettoyer
          if (isUsingVideoWakeLock && videoElement) {
            videoElement.pause();
            videoElement.remove();
            videoElement = null;
            isUsingVideoWakeLock = false;
            console.log('Vidéo de Wake Lock supprimée car API standard disponible');
          }
          
          return true; // Signal que l'API standard fonctionne
        } catch (err) {
          console.log('Wake Lock API non disponible, utilisation de l\'alternative vidéo');
          return createVideoWakeLock();
        }
      } 
      // Solution alternative pour Safari iOS et autres navigateurs sans API Wake Lock
      else {
        return createVideoWakeLock();
      }
    };
    
    // Fonction pour créer un wake lock basé sur une vidéo
    const createVideoWakeLock = () => {
      try {
        // Si un élément vidéo existe déjà et semble fonctionner, ne pas le recréer
        if (videoElement && videoElement.parentNode) {
          try {
            videoElement.play().then(() => {
              console.log('Wake Lock vidéo existant réactivé');
              isUsingVideoWakeLock = true;
              return true;
            }).catch(err => {
              console.log('Erreur lors de la relecture de la vidéo existante, création d\'un nouvel élément');
              // Si la lecture échoue, on nettoie et on continue pour créer un nouveau
              videoElement.pause();
              videoElement.remove();
              videoElement = null;
            });
          } catch (e) {
            // En cas d'erreur, on nettoie et on continue
            if (videoElement) {
              videoElement.pause();
              videoElement.remove();
              videoElement = null;
            }
          }
        }
        
        // Création d'un nouvel élément vidéo
        if (!videoElement) {
          videoElement = document.createElement('video');
          videoElement.setAttribute('playsinline', '');
          videoElement.setAttribute('muted', '');
          // Vidéo transparente, ultra-courte en base64
          videoElement.setAttribute('src', 'data:video/mp4;base64,AAAAIGZ0eXBtcDQyAAAAAG1wNDJtcDQxaXNvbWF2YzEAAATKbW9vdgAAAGxtdmhkAAAAANLEP5XSxD+VAAB1MAAAdU4AAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAACFpb2RzAAAAABCAgIAHAE/////+/wAAAiF0cmFrAAAAXHRraGQAAAAP0sQ/ldLEP5UAAAABAAAAAAAAAHUyAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAALAAAACQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAHUyAAAAAAABAAAAAAKobWRpYQAAACBtZGhkAAAAANLEP5XSxD+VAAB1MAAAdU5VxAAAAAAANmhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABMLVNNQVNIIFZpZGVvIEhhbmRsZXIAAAACC21pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAcNzdGJsAAAAwXN0c2QAAAAAAAAAAQAAALFhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAALAAkABIAAAASAAAAAAAAAABCkFWQyBDb2RpbmcAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP//AAAAOGF2Y0MBZAAf/+EAHGdkAB+s2UCgC/oAAAMADwABAAZAGBerEQAAABhzdHRzAAAAAAAAAAEAAAAeAAAB4AAAABRzdHNzAAAAAAAAAAEAAAABAAAAHHN0c2MAAAAAAAAAAQAAAAEAAAABAAAAAQAAAIxzdHN6AAAAAAAAAAAAAAAeAAADygAAAE8AAABPAAAATwAAAE8AAABOAAAATwAAAE8AAABPAAAATwAAAAAE8AAABPAAAATwAEAAAE8AAABPAAAATw8AAAAE8AAABPAAAATwAAAAAE8AAABPAAAATwBPAAAE8AAABPAAAATwAAAATwAAAE8AAABPAAAA4HN0Y28AAAAAAAAAAQAAADAAAABidWR0YQAAAFptZXRhAAAAAAAAACFoZGxyAAAAAAAAAABtZGlyYXBwbAAAAAAAAAAAAAAAAC1pbHN0AAAAJal0b28AAAAdZGF0YQAAAAEAAAAATGF2ZjU2LjQwLjEwMQ==');
          videoElement.setAttribute('loop', '');
          videoElement.style.width = '1px';
          videoElement.style.height = '1px';
          videoElement.style.position = 'fixed';
          videoElement.style.top = '0';
          videoElement.style.left = '0';
          videoElement.style.opacity = '0';
          videoElement.style.pointerEvents = 'none';
          document.body.appendChild(videoElement);
          
          videoElement.muted = true;
          return videoElement.play().then(() => {
            console.log('Wake Lock activé via vidéo en arrière-plan - écran maintenu allumé pour l\'admin');
            isUsingVideoWakeLock = true;
            return true;
          }).catch(err => {
            console.error('Erreur lors de la lecture de la vidéo:', err);
            return false;
          });
        }
        return false;
      } catch (err) {
        console.error('Erreur lors de la création du wake lock vidéo:', err);
        return false;
      }
    };
    
    // Gérer les changements de visibilité pour réactiver le wake lock
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && isConnectedToRoom) {
        // Réactiver le wake lock quand l'administrateur revient sur la page
        if ('wakeLock' in navigator && !wakeLock) {
          enableWakeLock();
        } else if (isUsingVideoWakeLock && videoElement) {
          // Seulement tenter de relancer la vidéo si c'est la méthode qu'on utilise
          videoElement.play().catch(err => {
            console.error('Erreur lors de la reprise de la vidéo:', err);
            // Si la reprise échoue, essayer de recréer complètement le mécanisme de wake lock
            createVideoWakeLock();
          });
        }
      }
    };
    
    // Acquérir le wake lock uniquement lorsque l'administrateur est connecté à une salle
    if (isConnectedToRoom) {
      enableWakeLock();
      // Ajouter un gestionnaire d'événements pour réactiver le wake lock
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    
    // Libérer le wake lock quand l'administrateur quitte la salle
    return () => {
      if (wakeLock) {
        wakeLock.release()
          .then(() => console.log('Wake Lock libéré'))
          .catch(e => console.log('Erreur lors de la libération du Wake Lock'));
      }
      
      if (videoElement) {
        videoElement.pause();
        videoElement.remove();
        console.log('Vidéo de Wake Lock supprimée');
      }
      
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isConnectedToRoom]); // Ne dépend que de la valeur de 'isConnectedToRoom'

  const handleConnectMusic = () => {
    if (!isConnectedToRoom || !connectableProvider) return;
    connectableProvider.connect(roomCode);
    setCurrentRoomOptions(prev => ({ ...prev, musicProvider: connectableProvider.id }));
  };

  const handleDisconnectMusic = async () => {
    try {
      const result = await connectableProvider?.disconnect(roomCode);
      if (result?.success) {
        await refreshStatus();
        
        // *** AJOUTER : Mise à jour locale ***
        setCurrentRoomOptions(prev => ({
          ...prev,
          musicProvider: null, spotifyEnabled: false
        }));
        console.log('[AdminRoomView] Spotify désactivé localement');
      }
    } catch (error) {
      console.error('Erreur de déconnexion du service musical:', error);
    }
  };

  // Version améliorée de handleKick dans AdminRoomView.js
const handleKick = async (playerId) => {
  if (roomCode) {
    try {
      // Émettre l'événement avec plus d'informations pour que le serveur puisse tenir une liste
      const response = await kickPlayer(roomCode, playerId, players[playerId]?.pseudo);
      
      if (response && response.error) {
        console.error("Erreur lors du kick:", response.error);
        alert(`Erreur: ${response.error}`);
      }
    } catch (error) {
      console.error("Erreur lors du kick:", error);
    }
  }
};


  const handleResetBuzzer = () => {
    if (roomCode) {
      resetBuzzer(roomCode, true);
      setBuzzedPlayer(null);
      // ✅ Nettoyer la référence forcée
      forceModalRef.current = null;
      isModalForcedRef.current = false;
      lastProcessedBuzzRef.current = null; // ✅ Nettoyer la protection anti-spam
      // Réinitialiser l'état trouvé pour la nouvelle piste/question
      setFoundArtist(false);
      setFoundTitle(false);
    }
  };

  const handlePauseToggle = async () => {
    if (roomCode) {
      try {
        console.log(`Tentative de ${paused ? 'reprise' : 'pause'} du jeu`);
        const newPauseState = !paused;
        
        // ❌ NE PAS mettre à jour l'état local immédiatement
        // setPaused(newPauseState);
        
        // Envoyer la commande au serveur
        const response = await togglePause(roomCode, newPauseState);
        
        if (response && response.error) {
          console.error(`Erreur lors du changement de pause:`, response.error);
          alert(`Erreur: ${response.error}`);
        } else {
          console.log(`Jeu ${newPauseState ? 'en pause' : 'repris'} avec succès`);
          // ✅ L'état sera mis à jour via l'événement 'game_paused' du serveur
        }
      } catch (error) {
        console.error("Exception lors du toggle pause:", error);
        alert(`Erreur: ${error.message}`);
      }
    }
  };

  const handleScoreChange = (playerId, newScore) => {
    setScoreUpdates({ ...scoreUpdates, [playerId]: Number(newScore) });
  };

  const handleUpdateScore = (playerId) => {
   if (roomCode && scoreUpdates[playerId] !== undefined && players[playerId]) {
     const currentScore = players[playerId].score || 0;
     const newScore = Number(scoreUpdates[playerId]);
     const difference = newScore - currentScore;

     if (difference !== 0) {
       // Envoyer l'ajustement au backend via le nouvel événement
       adjustScore(roomCode, playerId, difference);
     }

     // Réinitialiser l'état local après envoi
     setScoreUpdates(prev => {
       const updates = { ...prev };
       delete updates[playerId];
       return updates;
     });
   }
 };

const handleIncrementScore = (playerId, adjustment) => { // Renommer 'increment' en 'adjustment' pour la clarté
  if (roomCode && players[playerId] && adjustment !== 0) { // Vérifier que l'ajustement n'est nul
    console.log(`[AdminRoomView] Appel adjustScore pour ${playerId} avec ajustement ${adjustment}`);
    // Appeler le nouveau service qui émet 'adjust_score'
    adjustScore(roomCode, playerId, adjustment);

    // L'UI se mettra à jour via l'événement 'update_players' reçu du backend
  } else {
    console.warn('[AdminRoomView] Données manquantes ou ajustement nul pour handleIncrementScore', { roomCode, playerId, adjustment });
  }
};

  const undoLastJudgment = async () => {
    if (!undoJudgmentId || undoPending) return;
    setUndoPending(true);
    try {
      const result = await getSocket().timeout(5_000).emitWithAck('undo_judgment', { roomCode, judgmentId: undoJudgmentId });
      if (result.error) {
        setUndoJudgmentId(current => current === undoJudgmentId ? undefined : current);
        notifyError(result.error);
      }
    } catch {
      notifyError('Le serveur n’a pas confirmé l’annulation du verdict.');
    } finally {
      setUndoPending(false);
    }
  };

  const resumeAfterJudgment = () => {
    const previous = judgmentPlayback.current;
    judgmentPlayback.current = (async () => {
      await previous?.catch(() => {});
      await provider?.play(roomCode);
    })();
    return judgmentPlayback.current;
  };

  const handleJudgeResponse = async (judgementType) => {
    if (buzzedPlayer && roomCode) {
      // ✅ PROTECTION 3 : Verrouiller immédiatement le joueur jugé
      // Cela garantit que même si l'état change, on juge le bon joueur
      const lockedPlayer = {
        playerId: buzzedPlayer.playerId,
        pseudo: buzzedPlayer.pseudo
      };
      
      console.log("[AdminRoomView] 🔒 Joueur verrouillé pour jugement:", lockedPlayer);
      
      // ✅ MARQUER le début du traitement
      setIsProcessingJudgment(true);
      console.log("[AdminRoomView] Début traitement jugement");
      
      // ✅ FERMER IMMÉDIATEMENT la modal quand l'admin clique
      setBuzzedPlayer(null);
      // ⚠️ NE JAMAIS effacer forceModalRef ici !
      // Un buzz peut arriver pendant l'émission de reset_buzzer
      // C'est onResetBuzzer qui gérera le nettoyage
      isModalForcedRef.current = false;
      
      // ✅ UTILISER lockedPlayer (pas buzzedPlayer qui pourrait changer)
      judgeResponse(roomCode, lockedPlayer.playerId, judgementType);
      
      console.log("[AdminRoomView] 📤 Jugement envoyé au backend:", {
        player: lockedPlayer.pseudo,
        playerId: lockedPlayer.playerId,
        judgement: judgementType
      });
  
      // Met à jour l'état localement basé sur le jugement
      if (judgementType === 'correct_title') {
        setFoundTitle(true);
      } else if (judgementType === 'correct_artist') {
        setFoundArtist(true);
      } else if (judgementType === 'correct_both') {
        setFoundArtist(true);
        setFoundTitle(true);
      }
  
      // Gérer la reprise Spotify côté client si nécessaire
      if (musicConnected && !(lyricsCut && judgementType === 'incorrect')) {
        try {
          await resumeAfterJudgment();
        } catch (error) {
          console.error('Erreur de reprise de la lecture:', error);
        }
      }
  
      // ⚠️ NE PLUS utiliser de timeout ici
      // C'est onResetBuzzer qui débloquera isProcessingJudgment
      console.log("[AdminRoomView] En attente de reset_buzzer du serveur...");
    }
  };

  const handlePassBuzz = async () => {
    if (buzzedPlayer && roomCode) {
      // ✅ PROTECTION 3 : Verrouiller immédiatement le joueur
      const lockedPlayer = {
        playerId: buzzedPlayer.playerId,
        pseudo: buzzedPlayer.pseudo
      };
      
      console.log("[AdminRoomView] 🔒 Joueur verrouillé pour pass/annulation:", lockedPlayer);
      
      // ✅ MARQUER le début du traitement
      setIsProcessingJudgment(true);
      console.log("[AdminRoomView] Début traitement pass/annulation");
      
      // ✅ FERMER IMMÉDIATEMENT la modal quand l'admin clique
      setBuzzedPlayer(null);
      
      // ⚠️ NE JAMAIS effacer forceModalRef ici !
      // Un buzz peut arriver pendant l'émission de reset_buzzer
      // C'est onResetBuzzer qui gérera le nettoyage
      isModalForcedRef.current = false;
      
      // On pourrait juste reset le buzzer, ou informer le serveur que le buzz est annulé/passé
      // Pour l'instant, on reset simplement, le serveur ne fera rien si personne n'a buzzé
      resetBuzzer(roomCode); // Demande au serveur de réactiver les buzzers pour tous

      if (musicConnected && !lyricsCut) {
        try {
          await resumeAfterJudgment();
        } catch (error) {
          console.error('Erreur de reprise de la lecture:', error);
        }
      }

      // ⚠️ NE PLUS utiliser de timeout ici
      // C'est onResetBuzzer qui débloquera isProcessingJudgment
      console.log("[AdminRoomView] En attente de reset_buzzer du serveur...");
    }
  };

  const handleSortByScore = () => {
    setSortByScore(true);
    setSortDescending(!sortDescending);
  };

  const handleSortByPseudo = () => {
    setSortByScore(false);
    setSortDescending(!sortDescending);
  };

  const handleCloseRoom = async () => {
    if (!roomCode) return;
    
    try {
      // Récupérer l'intention de sauvegarde AVANT la fermeture
      const saveRequested = currentRoomOptions.saveRoom;
      
      const response = await closeRoom(roomCode, saveRequested);
      
      if (response && response.error) {
        console.error("Erreur lors de la fermeture de la salle:", response.error);
        alert(`Erreur: ${response.error}`);
        setShowCloseRoomModal(false);
      } else {
        console.log("Salle fermée avec succès");
        
        // NOUVEAU : Passer l'intention de sauvegarde à la modal
        setCloseStatus({ 
          roomClosed: true, 
          dataSaved: response?.dataSaved ?? false,
          saveRequested: saveRequested // AJOUTER cette information
        });
        
        setShowCloseRoomModal(false);
        setShowPostCloseModal(true);
      }
    } catch (error) {
      console.error("Exception lors de la fermeture de la salle:", error);
      
      // En cas d'erreur, on ne connaît pas l'intention
      setCloseStatus({ 
        roomClosed: false, 
        dataSaved: false,
        saveRequested: currentRoomOptions.saveRoom // Garder l'intention originale
      });
      
      setShowCloseRoomModal(false);
      setShowPostCloseModal(true);
    }
  };

  const handleForceShowTitle = () => {
    if (roomCode && !foundTitle) { // N'envoyer que si pas déjà affiché
      console.log(`[AdminRoomView] Demande manuelle: Afficher Titre pour room ${roomCode}`);
      forceShowTitle(roomCode);
    }
  };

  const handleLyricsReveal = () => {
    handleForceShowTitle();
    if (musicConnected) void runMusicCommand(provider.play, true);
  };

  const handlePassage = (direction: 'previous' | 'next') => {
    getSocket().emit('lyrics_passage', { roomCode, direction }, ({ error, positionMs }: { error?: string; positionMs?: number }) => {
      if (error) return notifyError(error);
      if (!musicConnected) return;
      void runMusicCommand(async code => {
        const moved = await provider.seek(code, positionMs!) as { success?: boolean } | undefined;
        return moved?.success === false ? moved : provider.play(code);
      }, true);
    });
  };

  const handleForceShowArtist = () => {
    if (roomCode && !foundArtist) { // N'envoyer que si pas déjà affiché
      console.log(`[AdminRoomView] Demande manuelle: Afficher Artiste pour room ${roomCode}`);
      forceShowArtist(roomCode);
    }
  };

  const handleForceHideTitle = () => {
    if (roomCode && foundTitle) { // N'envoyer que si affiché
      console.log(`[AdminRoomView] Demande manuelle: Masquer Titre pour room ${roomCode}`);
      forceHideTitle(roomCode); // Nouvelle fonction service socket
    }
  };

  const handleForceHideArtist = () => {
    if (roomCode && foundArtist) { // N'envoyer que si affiché
      console.log(`[AdminRoomView] Demande manuelle: Masquer Artiste pour room ${roomCode}`);
      forceHideArtist(roomCode); // Nouvelle fonction service socket
    }
  };

  const handleNextQuestion = () => {
    const socket = getSocket();
    socket.emit('next_question', { roomCode });
  };

  // Calcul des joueurs triés avec useMemo (React 19.2 optimization)
  const sortedPlayers = useMemo(() => {
    return Object.entries(players)
      .filter(([, player]) => !player.isAdmin)
      .sort(([, playerA], [, playerB]) =>
        sortByScore
          ? (sortDescending ? playerB.score - playerA.score : playerA.score - playerB.score)
          : (sortDescending ? playerB.pseudo.localeCompare(playerA.pseudo) : playerA.pseudo.localeCompare(playerB.pseudo))
      );
  }, [players, sortByScore, sortDescending]);

  // Ouvrir la vue spectateur dans un nouvel onglet
  const openSpectatorView = () => {
    if (roomCode) {
      window.open(`/spectator/${roomCode}`, '_blank');
    }
  };

  return (
    <div className="admin-container tw:mx-auto tw:my-2.5 tw:flex tw:w-full tw:max-w-[1200px] tw:flex-col tw:overflow-hidden tw:rounded-panel tw:bg-white/80 tw:p-6 tw:text-ink tw:shadow-card tw:max-[993px]:p-4 tw:min-[590px]:max-[683px]:my-0.5 tw:max-[481px]:p-3 tw:short:p-3 tw:dark:bg-surface-dark/75 tw:dark:shadow-[0_0_0_1px_rgb(255_255_255/0.12)] tw:dark:text-ink-dark">
      {/* `relative` : l'en-tête passe devant le haut de la liste, comme la ligne d'accent */}
      <div className="tw:relative tw:rounded-card tw:bg-line tw:p-2.5 tw:before:absolute tw:before:inset-x-0 tw:before:top-0 tw:before:h-1 tw:before:rounded-t-[4px] tw:before:bg-linear-to-r tw:before:from-brand tw:before:to-[rgb(var(--brand-rgb)/0.4)] tw:before:content-[''] tw:short:mb-2 tw:short:flex tw:short:flex-wrap tw:short:items-center tw:short:justify-center tw:short:gap-x-4 tw:short:p-2 tw:dark:bg-surface-dark/70 tw:dark:before:from-brand-neon tw:dark:before:to-brand-neon/40">
        {roomCode && (
          <Button
            variant="ghost"
            size="lg"
            className="tw:bg-accent/15! tw:text-accent! tw:hover:bg-accent/25! tw:max-md:mb-3 tw:max-md:w-full tw:short:mb-0 tw:short:w-auto tw:short:px-3 tw:short:py-1.5 tw:short:text-[0.8rem] tw:dark:bg-[#818cf8]/15! tw:dark:text-[#a5b4fc]!"
            onClick={openSpectatorView}
            title="Ouvrir la vue spectateur dans un nouvel onglet"
          >
            👁️ Vue Spectateur
          </Button>
        )}
        <h2 className="tw:m-0 tw:mb-2 tw:text-center tw:text-2xl tw:font-medium tw:leading-[1.2] tw:short:hidden">
          Gestion de salle Admin
        </h2>
        {roomCode && (
          <div className="tw:mb-6 tw:text-center tw:short:mb-0">
            <h3 className={cn(fluidTitle, 'tw:m-0 tw:mb-2 tw:short:mb-0 tw:short:text-xl')}>Salle : {roomCode}</h3>
          </div>
        )}
      </div>
      {roomCode ? (
        <div className="tw:flex tw:min-h-0 tw:flex-1 tw:flex-col tw:overflow-hidden tw:rounded-card tw:bg-white/50 tw:px-4 tw:pb-4 tw:max-[993px]:px-3 tw:max-[993px]:pb-3 tw:short:p-2 tw:dark:bg-surface-dark/50">
          <div className="tw:flex tw:items-center tw:justify-between tw:gap-2">
            <h3 className={cn(fluidTitle, 'tw:mt-5 tw:mb-2 tw:short:m-0 tw:short:text-[1.1rem]')}>Liste des joueurs :</h3>
            <div className="tw:flex tw:shrink-0 tw:items-center">
              {activeMusicId && (
                <MusicControls
                  playing={musicPlaying}
                  disabled={!musicConnected}
                  onPrevious={() => void runMusicCommand(provider.previous)}
                  onToggle={() => void runMusicCommand(musicPlaying ? provider.pause : provider.play, !musicPlaying)}
                  onNext={requestNextTrack}
                />
              )}
              <MusicMenu
                roomCode={roomCode}
                trackId={currentTrackInfo?.id}
                activeId={activeMusicId}
                connected={musicConnected}
                disabled={!isConnectedToRoom}
                buzzed={!!buzzedPlayer}
                onSelect={providerId => {
                  if (providerId === youtubeProviderId) setYoutubeOpen(true);
                  else setShowMusicConnectionModal(true);
                }}
                lyricsEnabled={currentRoomOptions.lyricsEnabled !== false}
                onLyricsChange={enabled => getSocket().emit('set_lyrics_enabled', { roomCode, enabled })}
                wordByWord={currentRoomOptions.lyricsWordByWord !== false}
                onWordByWordChange={enabled => getSocket().emit('set_lyrics_word_by_word', { roomCode, enabled })}
              />
              
              <Button variant="ghost" size="lg" className={sortButton} onClick={handleSortByScore}>
                {sortByScore ? (sortDescending ? '📊🔽' : '📊🔼') : '📊'}
              </Button>
              <Button variant="ghost" size="lg" className={sortButton} onClick={handleSortByPseudo}>
                {!sortByScore ? (sortDescending ? '🆎🔼' : '🆎🔽') : '🆎'}
              </Button>
            </div>
          </div>
          {currentRoomOptions.whoGame && whoRound && (
            <WhoRoundBar
              round={whoRound}
              onNext={whoNext}
              onThemes={() => askWho('who_themes')}
              options={currentRoomOptions}
              onSettings={settings => askWho('who_settings', { settings })}
            />
          )}
          {!currentRoomOptions.whoGame && nextStatus && (
            <div className="tw:mb-2 tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2 tw:rounded-xl tw:bg-brand/10 tw:px-3 tw:py-2 tw:text-sm">
              <span role="status">{nextStatus.pending ? 'Changement de piste…' : nextStatus.message}</span>
              {!nextStatus.pending && <Button size="sm" onClick={() => void nextTrack()}>Réessayer</Button>}
            </div>
          )}
          {!currentRoomOptions.whoGame && undoJudgmentId && !buzzedPlayer && (
            <div className="tw:mb-2 tw:flex tw:justify-end">
              <Button size="sm" variant="secondary" disabled={undoPending || nextStatus?.pending} onClick={() => void undoLastJudgment()}>
                Annuler le verdict
              </Button>
            </div>
          )}
          {currentRoomOptions.yearGame && currentTrackInfo && (
            <YearRoundBar
              round={yearRound}
              track={currentTrackInfo}
              onYear={year => getSocket().emit('year_set', { roomCode, year }, ({ error }: { error?: string }) => error && notifyError(error))}
              onReveal={() => getSocket().emit('year_reveal', { roomCode })}
              autoNext={currentRoomOptions.yearAutoNext !== false}
              onAutoNextChange={enabled => getSocket().emit('set_year_auto_next', { roomCode, enabled })}
              onNext={requestNextTrack}
              onStay={() => getSocket().emit('year_stay', { roomCode, roundId: yearRound?.id })}
            />
          )}
          {currentRoomOptions.lyricsGame && currentTrackInfo && (lyricsRound?.phase === 'revealed' || lyricsRound?.phase === 'listening' || (!foundArtist && !foundTitle)) && (
            <LyricsRoundBar
              round={lyricsRound}
              paused={paused}
              disabled={!!buzzedPlayer}
              autoNext={currentRoomOptions.lyricsAutoNext !== false}
              onAutoNextChange={enabled => getSocket().emit('set_lyrics_auto_next', { roomCode, enabled })}
              onReveal={handleLyricsReveal}
              onPassage={handlePassage}
              onNext={() => void nextTrack()}
              onStay={() => getSocket().emit('lyrics_stay', { roomCode })}
              onLeadChange={leadMs => getSocket().emit('lyrics_cut_lead', { roomCode, leadMs })}
            />
          )}
          <div className="tw:min-h-0 tw:flex-auto tw:overflow-y-auto tw:rounded-xl tw:bg-white tw:p-2 tw:[scrollbar-width:thin] tw:max-[993px]:p-1 tw:min-[590px]:max-[683px]:p-0.5 tw:dark:bg-[#121d30] tw:[&::-webkit-scrollbar]:w-1.5 tw:[&::-webkit-scrollbar-thumb]:rounded-full tw:[&::-webkit-scrollbar-thumb]:bg-[rgb(var(--brand-rgb)/0.3)] tw:dark:[&::-webkit-scrollbar-thumb]:bg-brand-neon/50">
            <table className="tw:w-full tw:border-separate tw:border-spacing-0 tw:max-[993px]:text-[0.9rem] tw:max-md:text-[0.85rem] tw:max-[481px]:text-[0.8rem]">
              <thead>
                <tr>
                  <th className={cn(headCell, pseudoCell)}>Pseudo</th>
                  <th className={headCell}>Score</th>
                  <th className={headCell}>Statut</th>
                  <th className={headCell}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {sortedPlayers.map(([playerId, player]) => (
                  <tr key={playerId} className="tw:odd:bg-[#f2f2f2] tw:hover:bg-[#e6e6e6] tw:dark:odd:bg-[#374255] tw:dark:even:bg-[#4a5568] tw:dark:hover:bg-[#576275]">
                    <td className={cn(cell, pseudoCell)}>{player.pseudo}</td>
                    <td className={cell}>{player.score}</td>
                    <td className={cn(cell, 'tw:w-20 tw:text-center tw:max-[993px]:w-[65px] tw:max-md:w-[55px] tw:max-[481px]:w-[45px]')}>
                      {/* Remplacer l'emoji par les icônes Radix */}
                      <span className={cn(statusIcon, player.disconnected ? 'tw:bg-danger/10 tw:text-danger tw:dark:bg-danger/20' : 'tw:bg-success/10 tw:text-success tw:dark:bg-brand-neon/15 tw:dark:text-brand-neon')}>
                        {player.disconnected ? <ExclamationTriangleIcon /> : <CheckIcon />}
                      </span>
                    </td>
                    <td className={cn(cell, 'tw:whitespace-nowrap')}>
                      <div className="tw:flex tw:items-center tw:justify-end tw:gap-[14px] tw:max-md:justify-start tw:max-md:gap-[13px]">
                        <Button
                          variant="success"
                          size="sm"
                          className={scoreButton}
                          // Utiliser handleIncrementScore avec la valeur positive des options
                          onClick={() => handleIncrementScore(playerId, currentRoomOptions.pointsCorrect)}
                        >
                          +{currentRoomOptions.pointsCorrect} {/* Afficher la valeur dynamique */}
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          className={scoreButton}
                          // Utiliser handleIncrementScore avec la valeur négative des options
                          onClick={() => handleIncrementScore(playerId, -currentRoomOptions.pointsWrong)}
                        >
                          -{currentRoomOptions.pointsWrong} {/* Afficher la valeur dynamique */}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <p>Aucune salle définie.</p>
      )}

      {showKickList && (
        <KickPlayerModal
          show={showKickList}
          players={players}
          onKick={handleKick}
          onClose={() => setShowKickList(false)}
        />
      )}

      {showUpdateScoreList && (
        <UpdateScoreModal
          show={showUpdateScoreList}
          players={players}
          scoreUpdates={scoreUpdates}
          onScoreChange={handleScoreChange}
          onUpdateScore={handleUpdateScore}
          onClose={() => setShowUpdateScoreList(false)}
        />
      )}
      
      {(buzzedPlayer || forceModalRef.current) && (() => {
        // ✅ Utiliser soit l'état, soit la référence forcée
        const modalPlayer = buzzedPlayer || forceModalRef.current;
        
        // ✅ CORRECTION : Toujours afficher la modal si on a un joueur, peu importe le flag de traitement
        return (
          <BuzzReceivedModal
            show={!!modalPlayer} // Afficher si on a un joueur, peu importe isProcessingJudgment
            pseudo={modalPlayer.pseudo}
            roomType={currentRoomOptions.roomType}
            onJudgeResponse={handleJudgeResponse}
            onPass={handlePassBuzz}
            foundArtist={foundArtist}
            foundTitle={foundTitle}
            answer={lyricsCut ? lyricsRound?.answer : undefined}
          />
        );
      })()}

      <div className={cn(bottomBar, 'tw:mt-4 tw:border-t tw:p-4 tw:max-[993px]:p-3 tw:short:mt-2 tw:short:p-2')}>
        <Button
          variant="danger"
          size="lg"
          className={actionButton}
          onClick={() => setShowKickList(!showKickList)}
        >
          Kick joueur
        </Button>
        <Button
          variant="secondary"
          size="lg"
          className={actionButton}
          onClick={() => setShowUpdateScoreList(!showUpdateScoreList)}
        >
          {showUpdateScoreList ? 'Masquer la liste' : 'Modif. score'}
        </Button>
        <Button
          variant="warning"
          size="lg"
          className={actionButton}
          onClick={handleResetBuzzer}
        >
          Reset Buzzer
        </Button>
               
        <Button
          variant={paused ? 'success' : 'danger'}
          size="lg"
          className={actionButton}
          onClick={handlePauseToggle}
        >
          {paused ? 'Reprendre' : 'Pause'}
        </Button>
        
        {/* NOUVEAU : Bouton Question suivante intégré */}
        {((foundArtist || foundTitle) && !musicConnected) && (
          <Button 
            size="lg"
            onClick={handleNextQuestion}
            className={actionButton}
            title="Passer à la question suivante"
          >
            Question ➡️
          </Button>
        )}
      </div>
      <div className={cn(bottomBar, 'tw:px-4 tw:pb-4 tw:max-[993px]:px-3 tw:max-[993px]:pb-3 tw:short:border-t tw:short:px-2 tw:short:py-1')}>
        <Button
          variant="danger"
          size="lg"
          className="tw:min-h-[52px] tw:w-full tw:bg-linear-135 tw:from-danger tw:to-danger-strong tw:shadow-[0_4px_12px_rgb(220_53_69/0.3)] tw:short:min-h-10 tw:short:py-2"
          onClick={() => setShowCloseRoomModal(true)}
        >
          Fermer la salle
        </Button>
      </div>
      {showCloseRoomModal && (
        <CloseRoomModal
          show={showCloseRoomModal}
          onConfirm={handleCloseRoom}
          onCancel={() => setShowCloseRoomModal(false)}
        />
      )}
      
      {showPostCloseModal && (
        <PostCloseModal
          show={showPostCloseModal}
          closeStatus={closeStatus}
          onClose={() => {
            // Nettoyer le localStorage
            localStorage.removeItem('roomCode');
            
            // Fermer la modale
            setShowPostCloseModal(false);
            
            // Rediriger vers la page d'accueil
            navigate('/');
          }}
        />
      )}

      {isConnectedToRoom && !closeStatus.roomClosed && (youtubeActive || youtubeOpen) && (
        <YouTubePanel
          roomCode={roomCode}
          track={currentTrackInfo}
          open={youtubeOpen}
          active={youtubeActive}
          buzzed={!!buzzedPlayer}
          foundTitle={foundTitle}
          foundArtist={foundArtist}
          onForceShowTitle={handleForceShowTitle}
          onForceShowArtist={handleForceShowArtist}
          onForceHideTitle={handleForceHideTitle}
          onForceHideArtist={handleForceHideArtist}
          onOpen={() => setYoutubeOpen(true)}
          onClose={() => setYoutubeOpen(false)}
          onPlayingChange={setMusicPlaying}
          onNext={requestNextTrack}
          onNewVideo={() => {
            if (placesTracks) void silence();
          }}
        />
      )}

      {showMusicConnectionModal && connectableProvider && (
        <MusicConnectionModal
          show={showMusicConnectionModal}
          provider={connectableProvider}
          connected={musicConnected}
          user={status.user}
          hasDevices={status.hasDevices}
          onConnect={() => {
            handleConnectMusic();
            setShowMusicConnectionModal(false);
          }}
          onChangeAccount={() => {
            handleConnectMusic(); // Relance l'auth pour changer
            setShowMusicConnectionModal(false);
          }}
          onDisconnect={() => {
            handleDisconnectMusic();
            setShowMusicConnectionModal(false);
          }}
          onClose={() => setShowMusicConnectionModal(false)}
          foundTitle={foundTitle}
          foundArtist={foundArtist}
          onForceShowTitle={handleForceShowTitle}
          onForceShowArtist={handleForceShowArtist}
          onForceHideTitle={handleForceHideTitle}
          onForceHideArtist={handleForceHideArtist}
          currentTrackInfo={currentTrackInfo} // NOUVEAU
        />
      )}
    </div>
  );
}

// La vue n'est montée qu'une fois l'accès vérifié : la monter suffit à prendre la main sur la salle.
// Simple confort d'affichage : c'est le serveur qui vérifie le jeton.
function AdminRoomGuard() {
  const navigate = useNavigate();
  const [allowed] = useState(() => adminToken() !== null);

  useEffect(() => {
    if (!allowed) {
      alert("Accès refusé. Veuillez revenir sur l'accueil.");
      navigate('/');
    }
  }, []);

  return allowed ? <AdminRoomView /> : null;
}

export default AdminRoomGuard;

