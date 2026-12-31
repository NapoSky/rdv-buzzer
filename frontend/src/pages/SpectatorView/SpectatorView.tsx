import type { Players, RoomOptions, Track } from '../../types/game';
import React, { useState, useEffect, useContext, useEffectEvent } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { SocketContext } from '../../contexts/SocketContext';
import SpectatorMusicStage from './SpectatorMusicStage';
import { roomMusicProviderId, subscribeToTrackChanges } from '../../services/music/roomMusic';
import { EyeOpenIcon } from '@radix-ui/react-icons';
import { QRCodeSVG } from 'qrcode.react';
import { brand, brandAssets, getWifiQRString } from '../../config/brand';
import wifiIcon from '../../assets/icons/wifi-icon.svg';
import Button from '../../components/ui/Button';
import { cn } from '../../components/ui/cn';
import BuzzOverlay, { type BuzzVerdict } from './BuzzOverlay';
import CountdownOverlay from './CountdownOverlay';
import FadeOut from './FadeOut';
import YearRevealOverlay from './YearRevealOverlay';
import { useLyricsRound, useWhoRound, useYearRound } from '../../hooks/useGameRound';
import WhoStage, { WhoRevealOverlay } from './WhoStage';

// Transparences écrites en `rgba` : sans `color-mix` (Safari < 16.2), `bg-black/5` devient opaque.
// `spectator-view` : crochet de la coque de hauteur (`styles/base.css`)
const rootClass = 'spectator-view tw:box-border tw:flex tw:flex-col tw:gap-3 tw:overflow-hidden tw:bg-[linear-gradient(135deg,#f5f7fa_0%,#c3cfe2_100%)] tw:px-4 tw:pt-5 tw:pb-4 tw:text-ink tw:dark:bg-stage tw:dark:bg-none tw:dark:text-ink-dark tw:spec-md:gap-2 tw:spec-md:px-2 tw:spec-md:pt-[30px] tw:spec-md:pb-2 tw:spec-sm:px-1 tw:spec-sm:pb-1 tw:spec-xs:px-[0.2rem] tw:spec-xs:pb-[0.2rem]';
const panelClass = 'tw:rounded-card tw:border tw:border-solid tw:border-[rgba(0,0,0,0.05)] tw:bg-[rgba(255,255,255,0.95)] tw:shadow-[0_8px_20px_rgba(0,0,0,0.1)] tw:backdrop-blur-[15px] tw:dark:border-transparent tw:dark:bg-stage-surface tw:dark:shadow-none';

const pillClass = 'tw:rounded-[20px] tw:px-4 tw:py-2 tw:text-[0.9rem] tw:font-semibold tw:spec-sm:px-[0.8rem] tw:spec-sm:py-[0.4rem] tw:spec-sm:text-[0.8rem] tw:spec-xs:px-[0.6rem] tw:spec-xs:py-[0.3rem] tw:spec-xs:text-[0.75rem]';

// Classement : sur écran 768p (`spec-tvshort`), les lignes se serrent pour que les onze restent visibles
const cellClass = 'tw:border-0 tw:border-b tw:border-solid tw:border-[rgba(0,0,0,0.05)] tw:px-4 tw:py-[0.8rem] tw:text-left tw:text-[1.3rem] tw:dark:border-stage-hairline tw:spec-md:px-3 tw:spec-md:py-[0.6rem] tw:spec-md:text-[0.85rem] tw:spec-sm:p-2 tw:spec-sm:text-[0.8rem] tw:spec-xs:p-[0.4rem] tw:spec-xs:text-[0.75rem] tw:spec-tvshort:py-[0.2rem] tw:spec-tvshort:text-[1.05rem] tw:spec-tvshort:leading-[1.4]';
const headClass = cn(cellClass, 'tw:font-semibold tw:dark:text-[0.85rem] tw:dark:tracking-[0.08em] tw:dark:text-stage-muted tw:dark:uppercase tw:dark:spec-md:text-[0.85rem] tw:dark:spec-sm:text-[0.85rem] tw:dark:spec-xs:text-[0.75rem] tw:dark:spec-xs:tracking-normal tw:dark:spec-tvshort:text-[0.85rem]');
const columns = {
  rank: 'tw:w-20 tw:spec-sm:w-[50px] tw:spec-xs:w-[45px]',
  score: 'tw:spec-sm:w-[60px] tw:spec-xs:w-[55px]',
  status: 'tw:w-20 tw:spec-sm:w-[50px] tw:spec-xs:w-[45px]',
};
const rankBadgeClass = 'tw:inline-flex tw:items-center tw:justify-center tw:rounded-full tw:font-semibold';

const promoClass = 'tw:m-0 tw:rounded-[10px] tw:border tw:border-solid tw:px-[0.8rem] tw:py-[0.6rem] tw:text-center tw:text-[0.9rem] tw:leading-[1.3] tw:text-ink tw:transition-all tw:duration-200 tw:ease-[ease] tw:hover:-translate-y-px tw:hover:shadow-[0_4px_12px_rgba(0,0,0,0.1)] tw:dark:border-transparent tw:dark:bg-stage-raised tw:dark:bg-none tw:dark:text-ink-dark tw:spec-md:px-[0.7rem] tw:spec-md:py-2 tw:spec-md:mb-1 tw:spec-md:text-[0.65rem] tw:spec-sm:px-[0.6rem] tw:spec-sm:py-[0.4rem] tw:spec-sm:mb-[0.2rem] tw:spec-sm:text-[0.6rem] tw:spec-sm:leading-[1.2] tw:spec-xs:px-2 tw:spec-xs:py-[0.35rem] tw:spec-xs:text-[0.55rem] tw:[&_strong]:font-bold';

const qrItemClass = 'tw:flex tw:flex-col tw:items-center tw:gap-[1.2rem] tw:rounded-[20px] tw:border-0 tw:border-t-8 tw:border-solid tw:bg-[#eef0f4] tw:px-6 tw:pt-5 tw:pb-6 tw:dark:bg-surface-alt-dark';
const qrCodeClass = 'tw:h-auto tw:max-h-[300px] tw:w-auto tw:max-w-[300px] tw:rounded-xl tw:shadow-[0_8px_24px_rgba(0,0,0,0.15)] tw:transition-transform tw:duration-200 tw:ease-[ease] tw:hover:scale-105 tw:spec-md:max-h-[180px] tw:spec-md:max-w-[180px] tw:spec-sm:max-h-[220px] tw:spec-sm:max-w-[220px] tw:spec-wide:size-[min(42vh,32vw)] tw:spec-wide:max-h-none tw:spec-wide:max-w-none';
// `order-first` : le titre passe au-dessus de son code
const qrLabelClass = 'tw:order-first tw:m-0 tw:text-center tw:text-[1.1rem] tw:font-extrabold tw:text-ink tw:dark:text-ink-dark tw:spec-md:text-[0.85rem] tw:spec-sm:text-[0.9rem] tw:spec-wide:text-[clamp(1.3rem,3vh,2rem)]';

function ErrorScreen({ title, message, children }: React.PropsWithChildren<{ title: string; message: string }>) {
  return (
    <div className={rootClass}>
      <div className="tw:flex tw:min-h-0 tw:flex-1 tw:items-center tw:justify-center tw:p-8 tw:spec-sm:p-4">
        <div className="tw:max-w-[400px] tw:rounded-card tw:border-2 tw:border-solid tw:border-danger tw:bg-white tw:p-8 tw:text-center tw:shadow-[0_8px_32px_rgba(220,53,69,0.1)] tw:dark:bg-stage-surface tw:dark:shadow-[0_8px_32px_rgba(220,53,69,0.2)] tw:spec-sm:p-6">
          <EyeOpenIcon className="tw:mb-4 tw:size-16 tw:text-danger! tw:spec-sm:size-12" />
          <h2 className="tw:mt-0 tw:mb-4 tw:text-[1.5rem] tw:text-danger tw:spec-sm:text-[1.25rem]">{title}</h2>
          <p className="tw:mt-0 tw:mb-8 tw:leading-normal tw:text-ink-soft tw:dark:text-ink-soft-dark">{message}</p>
          {children}
        </div>
      </div>
    </div>
  );
}

function SpectatorView() {
  const { roomCode } = useParams();
  const socketContext = useContext(SocketContext);
  const lyricsRound = useLyricsRound(socketContext?.socket);
  const yearRound = useYearRound(socketContext?.socket);
  const whoRound = useWhoRound(socketContext?.socket);
  const [roomData, setRoomData] = useState(null);
  const [players, setPlayers] = useState<Players>({});
  const [buzzedBy, setBuzzedBy] = useState('');
  const [verdict, setVerdict] = useState<BuzzVerdict | null>(null);
  const [musicTrackInfo, setMusicTrackInfo] = useState<Track | null>(null);
  const [foundArtist, setFoundArtist] = useState(false);
  const [foundTitle, setFoundTitle] = useState(false);
  const [announced, setAnnounced] = useState({ artist: false, title: false });
  const [roomOptions, setRoomOptions] = useState<RoomOptions | null>(null);
  const [gameStatus, setGameStatus] = useState('waiting');
  const [scoreChanges, setScoreChanges] = useState({}); // Pour tracker les changements de score
  const [previousScores, setPreviousScores] = useState({}); // Pour comparer avec les scores précédents
  const [isRoomCodeHidden, setIsRoomCodeHidden] = useState(false);
  const [isQRModalOpen, setIsQRModalOpen] = useState(false);
  const [isWifiQRHidden, setIsWifiQRHidden] = useState(() => localStorage.getItem('spectatorWifiQRHidden') === 'true');
  const [roomError, setRoomError] = useState(''); // AJOUT DU STATE POUR GÉRER LES ERREURS DE SALLE
  const [trackChangeCountdown, setTrackChangeCountdown] = useState(null); // ✅ Décompte changement de piste (spectateur)
  const [isHeaderMenuVisible, setIsHeaderMenuVisible] = useState(false); // État pour le toggle du HeaderMenu
  const navigate = useNavigate();

  // Vérifier que le contexte socket existe
  if (!socketContext) {
    return <ErrorScreen title="Connexion non disponible" message="Impossible de se connecter au serveur" />;
  }

  const { socket } = socketContext;

  // ===== EFFECT EVENTS - Handlers stables qui lisent toujours les dernières valeurs =====
  
  const handleSpectatorRoomData = useEffectEvent((data) => {
    //console.log('Spectator room data (événement):', data);
    
    // Vérifier s'il y a une erreur dans la réponse
    if (data && data.error) {
      setRoomError(data.error);
      return;
    }
    
    // TRAITER LES DONNÉES ICI (au lieu d'attendre le callback)
    if (data) {
      setRoomData(data);
      
      // Initialiser les scores précédents
      const initialScores = {};
      Object.keys(data.players || {}).forEach(playerId => {
        const player = data.players[playerId];
        if (!player.isAdmin) {
          initialScores[player.pseudo] = player.score;
        }
      });
      setPreviousScores(initialScores);
      
      // Traiter les joueurs avec leurs statuts de connexion
      const playersWithConnection = {};
      Object.keys(data.players || {}).forEach(playerId => {
        playersWithConnection[playerId] = {
          ...data.players[playerId],
          connected: data.players[playerId].connected !== false
        };
      });
      
      setPlayers(playersWithConnection);
      setRoomOptions(data.options);
      setMusicTrackInfo(data.currentTrack);
      setFoundArtist(data.artistFound || false);
      setFoundTitle(data.titleFound || false);
      setBuzzedBy(data.buzzedBy || '');
      setGameStatus(data.paused ? 'paused' : 'playing');
      
      // Réinitialiser l'erreur si tout va bien
      setRoomError('');
    }
  });

  const handleUpdatePlayers = useEffectEvent((newPlayers) => {
    //console.log('🔄 Update players:', newPlayers);
    
    // Convertir disconnected en connected pour cohérence
    const playersWithConnectionStatus = {};
    Object.keys(newPlayers || {}).forEach(playerId => {
      const player = newPlayers[playerId];
      playersWithConnectionStatus[playerId] = {
        ...player,
        connected: !player.disconnected
      };
    });
    
    // Mise à jour des joueurs AVANT de traiter les scores
    setPlayers(playersWithConnectionStatus);
    
    // Traiter les changements de score avec les scores précédents
    setPreviousScores(prevScores => {
      const currentScores = {};
      let hasScoreChanges = false;
      
      Object.keys(newPlayers || {}).forEach(playerId => {
        const player = newPlayers[playerId];
        if (!player.isAdmin) {
          currentScores[player.pseudo] = player.score;
          
          // Comparer avec le score précédent
          const previousScore = prevScores[player.pseudo];
          if (previousScore !== undefined) {
            const scoreDiff = player.score - previousScore;
            
            if (scoreDiff !== 0) {
              hasScoreChanges = true;
              
              // Traiter les changements de score
              setScoreChanges(prevChanges => {
                const existingChange = prevChanges[player.pseudo];
                let finalChange = scoreDiff;
                let animationType = scoreDiff > 0 ? 'positive' : 'negative';
                
                // Si une animation est déjà en cours, additionner les changements
                if (existingChange) {
                  const timeSinceStart = Date.now() - existingChange.timestamp;
                  // Si l'animation précédente a moins de 3 secondes, on cumule
                  if (timeSinceStart < 3000) {
                    finalChange = existingChange.cumulativeChange + scoreDiff;
                    animationType = finalChange > 0 ? 'positive' : 'negative';
                    //console.log(`📊 Cumulating score change for ${player.pseudo}: ${existingChange.cumulativeChange} + ${scoreDiff} = ${finalChange}`);
                  }
                }
                
                const updatedChanges = {
                  ...prevChanges,
                  [player.pseudo]: {
                    change: finalChange,
                    cumulativeChange: finalChange,
                    type: animationType,
                    timestamp: Date.now(),
                    isUpdated: !!existingChange
                  }
                };
                
                //console.log(`📊 ${existingChange ? 'Updated' : 'New'} score change for ${player.pseudo}: ${finalChange > 0 ? '+' : ''}${finalChange}`);
                
                return updatedChanges;
              });
            }
          }
        }
      });
      
      // Retourner les nouveaux scores seulement s'il y a eu des changements
      return currentScores;
    });
  });

  const handleBuzzed = useEffectEvent((data) => {
    //console.log('🔴 Buzz reçu:', data);
    const buzzedPlayer = data.buzzedBy || '';
    setBuzzedBy(buzzedPlayer);
    setVerdict(null);
  });

  const handleBuzzCleared = useEffectEvent(() => {
    //console.log('🔄 Buzz cleared');
    setBuzzedBy('');
  });

  const handleMusicTrackChanged = useEffectEvent((data) => {
    //console.log('🎵 Spotify track changed:', data);
    // Les données peuvent venir dans différents formats
    const newTrack = data.trackInfo || data.track || data.newTrack || null;
    setMusicTrackInfo(newTrack);
    setFoundArtist(false);
    setFoundTitle(false);
    // Clear le buzz car nouvelle piste
    setBuzzedBy('');
    setVerdict(null);

    // ✅ Lancer le décompte de 3 secondes pour les spectateurs
    setTrackChangeCountdown(3);
    
    // ✅ Décrémenter chaque seconde
    const countdownInterval = setInterval(() => {
      setTrackChangeCountdown((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(countdownInterval);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    
    // ✅ Nettoyer après 5 secondes
    setTimeout(() => {
      setTrackChangeCountdown(null);
      clearInterval(countdownInterval);
    }, 3000);
  });

  const handleJudgeAnswer = useEffectEvent((data) => {
    //console.log('⚖️ Judge answer:', data);
    setFoundArtist(data.artistFound || false);
    setFoundTitle(data.titleFound || false);
    const right = data.verdict?.judgment !== 'incorrect';
    // Dernière réponse attendue sur ce morceau : en Standard, une seule suffit
    const complete = Boolean(roomOptions?.roomType === 'Titre/Artiste'
      ? data.artistFound && data.titleFound
      : data.artistFound || data.titleFound);
    const track = data.trackInfo;
    // La réponse n'arrive qu'une fois trouvée ou dévoilée
    if (track) setMusicTrackInfo(track);
    if (data.undone) {
      setVerdict(null);
      return;
    }
    const answer = right && track ? {
      artist: complete || data.artistFound ? track.artist : undefined,
      title: complete || data.titleFound ? track.title : undefined,
      artworkUrl: complete ? track.artworkUrl : undefined
    } : null;

    // « Finis les paroles » : la réponse est une phrase, montrée sur la scène dès que la musique reprend
    if (roomOptions?.lyricsGame) {
      if (data.verdict) {
        setBuzzedBy('');
        setVerdict({ ...data.verdict, id: Date.now(), final: false, answer: null });
      }
      return;
    }

    // « Quelle année ? » : la scène montre déjà l'année et le morceau
    if (roomOptions?.yearGame && yearRound?.phase !== 'unavailable') return;

    if (data.verdict) {
      // Clear le buzz après jugement
      setBuzzedBy('');
      setVerdict({ ...data.verdict, id: Date.now(), final: right && complete, answer });
      return;
    }

    // Sans verdict, c'est l'admin qui dévoile (ou masque) lui-même. Un buzz en attente garde l'écran,
    // sauf si tout est dévoilé : le serveur l'annule alors avec reset_buzzer
    const revealed = (data.artistFound && !foundArtist) || (data.titleFound && !foundTitle);
    if (revealed && answer && (complete || !buzzedBy)) {
      setVerdict({ id: Date.now(), pseudo: '', judgment: 'reveal', points: 0, final: complete, answer });
    }
  });

  const handleGamePaused = useEffectEvent((data) => {
    //console.log('⏸️ Game paused:', data);
    setGameStatus(data.paused ? 'paused' : 'playing');
  });

  const handleRoomOptionsUpdated = useEffectEvent((options) => {
    //console.log('⚙️ Room options updated:', options);
    setRoomOptions(options);
  });

  const handlePlayerDisconnected = useEffectEvent((data) => {
    //console.log('🔴 Player disconnected:', data);
    setPlayers(prevPlayers => {
      const playerKey = Object.keys(prevPlayers).find(key => 
        prevPlayers[key].pseudo === data.pseudo || key === data.playerId
      );
      
      if (playerKey) {
        return {
          ...prevPlayers,
          [playerKey]: {
            ...prevPlayers[playerKey],
            connected: false
          }
        };
      }
      return prevPlayers;
    });
  });

  const handlePlayerConnected = useEffectEvent((data) => {
    //console.log('🟢 Player connected:', data);
    setPlayers(prevPlayers => {
      const playerKey = Object.keys(prevPlayers).find(key => 
        prevPlayers[key].pseudo === data.pseudo || key === data.playerId
      );
      
      if (playerKey) {
        return {
          ...prevPlayers,
          [playerKey]: {
            ...prevPlayers[playerKey],
            connected: true
          }
        };
      }
      return prevPlayers;
    });
  });

  const handleNextQuestion = useEffectEvent((data) => {
    //console.log('⏭️ Next question:', data);
    setBuzzedBy('');
    setVerdict(null);
    setFoundArtist(false);
    setFoundTitle(false);
    if (data.currentTrack) {
      setMusicTrackInfo(data.currentTrack);
    }
  });

  const handleBuzzerReset = useEffectEvent(() => {
    //console.log('🔄 Buzzer reset - Admin a passé');
    setBuzzedBy('');
  });

  const handleSpectatorError = useEffectEvent((error) => {
    console.error('Erreur spectateur:', error);
    setRoomError(error.message || 'Une erreur est survenue');
  });

  useEffect(() => {
    if (!socket || !roomCode) return;

    let connectionTimeout: ReturnType<typeof setTimeout>;
    const receiveRoom = (data) => {
      clearTimeout(connectionTimeout);
      handleSpectatorRoomData(data);
    };
    const join = () => {
      clearTimeout(connectionTimeout);
      connectionTimeout = setTimeout(() => {
        setRoomError("La salle demandée n'existe pas ou n'est plus disponible.");
      }, 3000);
      socket.emit('join_as_spectator', { roomCode });
    };

    // === ÉCOUTER TOUS LES ÉVÉNEMENTS avec Effect Events stables ===
    socket.on('spectator_room_data', receiveRoom);
    socket.on('connect', join);
    socket.on('update_players', handleUpdatePlayers);
    socket.on('buzzed', handleBuzzed);
    socket.on('buzz_cleared', handleBuzzCleared);
    const stopTrackChanges = subscribeToTrackChanges(socket, handleMusicTrackChanged);
    socket.on('judge_answer', handleJudgeAnswer);
    socket.on('game_paused', handleGamePaused);
    socket.on('room_options_updated', handleRoomOptionsUpdated);
    socket.on('next_question', handleNextQuestion);
    socket.on('player_disconnected', handlePlayerDisconnected);
    socket.on('player_connected', handlePlayerConnected);
    socket.on('reset_buzzer', handleBuzzerReset);
    socket.on('spectator_error', handleSpectatorError);
    if (socket.connected) join();

    // === NETTOYAGE ===
    return () => {
      clearTimeout(connectionTimeout);
      socket.off('connect', join);
      socket.off('spectator_room_data', receiveRoom);
      socket.off('update_players', handleUpdatePlayers);
      socket.off('buzzed', handleBuzzed);
      socket.off('buzz_cleared', handleBuzzCleared);
      stopTrackChanges();
      socket.off('judge_answer', handleJudgeAnswer);
      socket.off('game_paused', handleGamePaused);
      socket.off('room_options_updated', handleRoomOptionsUpdated);
      socket.off('next_question', handleNextQuestion);
      socket.off('player_disconnected', handlePlayerDisconnected);
      socket.off('player_connected', handlePlayerConnected);
      socket.off('reset_buzzer', handleBuzzerReset);
      socket.off('spectator_error', handleSpectatorError);
    };
  }, [socket, roomCode]);

  useEffect(() => {
    if (!verdict) return;
    // Un peu plus long quand il y a une réponse à lire, encore plus pour la solution complète
    const duration = verdict.final ? 4500 : verdict.answer ? 3800 : 2800;
    const timeout = setTimeout(() => setVerdict(null), duration);
    return () => clearTimeout(timeout);
  }, [verdict]);

  // Les bandeaux ne se retournent qu'une fois l'écran de buzz ou de verdict refermé
  useEffect(() => {
    if (!verdict && !buzzedBy) {
      setAnnounced({ artist: foundArtist, title: foundTitle });
    }
  }, [verdict, buzzedBy, foundArtist, foundTitle]);

  // AJOUTE ce useEffect pour gérer le nettoyage automatique des animations :
  useEffect(() => {
    // Nettoyer les animations expirées toutes les 500ms
    const cleanupInterval = setInterval(() => {
      setScoreChanges(prevChanges => {
        const now = Date.now();
        const cleanedChanges = {};
        let hasActiveChanges = false;
        
        Object.keys(prevChanges).forEach(pseudo => {
          const change = prevChanges[pseudo];
          const timeSinceStart = now - change.timestamp;
          
          // Garder l'animation si elle a moins de 3 secondes
          if (timeSinceStart < 3000) {
            cleanedChanges[pseudo] = change;
            hasActiveChanges = true;
          }
        });
        
        // Retourner un objet vide si aucune animation active pour éviter les re-rendus
        return hasActiveChanges ? cleanedChanges : {};
      });
    }, 500);
    
    return () => clearInterval(cleanupInterval);
  }, []);
    
  /* Wake Lock simple pour empêcher l'écran de s'éteindre */
useEffect(() => {
  let wakeLock = null;
  
  const enableWakeLock = async () => {
    // API Wake Lock standard (Chrome/Edge sur PC)
    if ('wakeLock' in navigator) {
      try {
        wakeLock = await navigator.wakeLock.request('screen');
        console.log('Wake Lock activé pour la vue spectateur');
        
        // Gérer la libération automatique
        wakeLock.addEventListener('release', () => {
          console.log('Wake Lock libéré automatiquement');
        });
        
      } catch (err) {
        console.log('Wake Lock non supporté ou refusé:', err.message);
      }
    } else {
      console.log('Wake Lock API non disponible sur ce navigateur');
    }
  };
  
  const handleVisibilityChange = async () => {
    // Réactiver le wake lock quand on revient sur la page
    if (document.visibilityState === 'visible' && roomData) {
      if (wakeLock && wakeLock.released) {
        try {
          wakeLock = await navigator.wakeLock.request('screen');
          console.log('Wake Lock réactivé après retour sur la page');
        } catch (err) {
          console.log('Impossible de réactiver le Wake Lock:', err.message);
        }
      }
    }
  };
  
  // Activer le wake lock quand les données sont chargées
  if (roomData) {
    enableWakeLock();
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }
  
  // Nettoyage
  return () => {
    if (wakeLock && !wakeLock.released) {
      wakeLock.release()
        .then(() => console.log('Wake Lock libéré (vue spectateur)'))
        .catch(e => console.log('Erreur libération Wake Lock:', e));
    }
    
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  };
}, [roomData]); // Déclencher quand roomData est disponible      

  // Calculer les données du classement AVANT les returns conditionnels
  const sortedPlayers = React.useMemo(() => {
    if (!players || Object.keys(players).length === 0) {
      return [];
    }
    return Object.values(players)
      .filter(player => !player.isAdmin) // Exclure les admins
      .sort((a, b) => b.score - a.score); // Trier par score décroissant
  }, [players]);

  const totalPlayers = sortedPlayers.length;
  const spotlightIndex = sortedPlayers.findIndex(player => player.pseudo === (verdict?.pseudo || buzzedBy));

  // Fonction pour revenir à l'accueil
  const navigateToHome = () => {
    navigate('/', { replace: true });
  };

  // MAINTENANT on peut faire les returns conditionnels
  if (!roomData && roomError) {
    return (
      <ErrorScreen title="Erreur de connexion" message={roomError}>
        <Button onClick={navigateToHome}>Retour à l'accueil</Button>
      </ErrorScreen>
    );
  }

  if (!roomData) {
    return (
      <div className={rootClass}>
        <div className="tw:flex tw:min-h-0 tw:flex-1 tw:flex-col tw:items-center tw:justify-center tw:p-4 tw:text-center">
          <div className="tw:mb-5 tw:size-10 tw:rounded-full tw:border-[3px] tw:border-solid tw:border-[rgba(0,0,0,0.1)] tw:border-t-brand tw:animate-spectator-spin tw:dark:border-[rgba(255,255,255,0.1)] tw:dark:border-t-[#40c9ff]" />
          <h2>Connexion à la salle {roomCode}...</h2>
          <p className="tw:m-0">Chargement des données en cours</p>
        </div>
      </div>
    );
  }

  const toggleRoomCodeVisibility = () => {
    setIsRoomCodeHidden(prev => !prev);
  };

  const toggleQRModal = () => {
    setIsQRModalOpen(prev => !prev);
  };

  const toggleWifiQR = () => {
    localStorage.setItem('spectatorWifiQRHidden', String(!isWifiQRHidden));
    setIsWifiQRHidden(!isWifiQRHidden);
  };

  const closeQRModal = () => {
    setIsQRModalOpen(false);
  };

  const toggleHeaderMenu = () => {
    setIsHeaderMenuVisible(prev => !prev);
    window.dispatchEvent(new Event('toggleSpectatorHeader'));
  };

  const lyricsPending = Boolean(roomOptions?.lyricsGame) && !foundArtist && !foundTitle;
  const lyricsListening = roomOptions?.lyricsGame && (gameStatus === 'paused' || lyricsRound?.phase === 'listening');
  const lyricsGap = roomOptions?.lyricsGame && !lyricsListening
    && (lyricsRound?.phase === 'revealed' || (lyricsPending && lyricsRound?.phase === 'cut')) ? lyricsRound : null;
  const lyricsSinging = lyricsListening ? 'listening' : lyricsPending && lyricsRound?.phase === 'playing' ? lyricsRound : null;
  const yearShown = roomOptions?.yearGame && yearRound?.phase !== 'unavailable' ? yearRound : null;
  const yearActive = yearShown?.phase === 'playing' || yearShown?.phase === 'revealed';
  const hasTrack = Boolean(roomMusicProviderId(roomOptions) && musicTrackInfo);
  const isWho = roomOptions?.whoGame === true;
  const whoShown = isWho ? whoRound : null;
  const readyForWho = new Set(whoShown?.phase === 'picking' ? whoShown.ready : []);
  const trackKey = musicTrackInfo?.id || `${musicTrackInfo?.artist}-${musicTrackInfo?.title}`;
  // Un masquage est immédiat (jamais de réponse qui fuit), une révélation attend `announced`
  const artistShown = foundArtist && announced.artist;
  const titleShown = foundTitle && announced.title;
  const isStandard = (roomOptions?.roomType || 'Standard') === 'Standard';
  // Dans un mode de jeu, le serveur donne titre et artiste d'office, sauf au morceau joué en manche Standard
  const modeRound = roomOptions?.lyricsGame ? lyricsRound : yearRound;
  const gameMode = Boolean(roomOptions?.lyricsGame || roomOptions?.yearGame) && modeRound?.phase !== 'unavailable';
  const given = Boolean(gameMode && musicTrackInfo?.artist && musicTrackInfo.title);
  const artistRevealed = given || (isStandard ? artistShown || titleShown : artistShown);
  const titleRevealed = given || (isStandard ? artistShown || titleShown : titleShown);

  const hiddenCount = totalPlayers - 11;

  return (
    <div className={rootClass}>
      <button 
        className="tw:group tw:fixed tw:top-0 tw:left-1/2 tw:z-[1001] tw:-translate-x-1/2 tw:cursor-pointer tw:rounded-t-none tw:rounded-b-lg tw:border-0 tw:bg-[rgba(111,66,193,0.15)] tw:px-4 tw:py-1 tw:opacity-20 tw:transition-all tw:duration-300 tw:ease-[ease] tw:hover:bg-[rgba(111,66,193,0.3)] tw:hover:pb-2 tw:hover:opacity-80 tw:dark:hover:bg-[rgba(111,66,193,0.2)] tw:dark:bg-[rgba(111,66,193,0.2)]"
        onClick={toggleHeaderMenu}
        title={isHeaderMenuVisible ? "Masquer le menu" : "Afficher le menu"}
        aria-label="Toggle header menu"
      >
        <span className="tw:block tw:text-[0.8rem] tw:leading-none tw:text-spectator tw:dark:text-[#b084ff]">{isHeaderMenuVisible ? '▲' : '▼'}</span>
      </button>

      {/* Header Zone */}
      <div className="tw:flex tw:shrink-0 tw:flex-col tw:gap-4 tw:spec-md:gap-3">
        <div className="tw:flex tw:items-center tw:justify-between tw:rounded-card tw:border tw:border-solid tw:border-[rgba(0,0,0,0.05)] tw:bg-[rgba(255,255,255,0.9)] tw:px-6 tw:py-4 tw:shadow-[0_4px_12px_rgba(0,0,0,0.1)] tw:backdrop-blur-[10px] tw:dark:border-transparent tw:dark:bg-transparent tw:dark:p-2 tw:dark:shadow-none tw:dark:backdrop-blur-none tw:dark:spec-md:p-2 tw:dark:spec-sm:p-2 tw:spec-md:flex-col tw:spec-md:items-stretch tw:spec-md:gap-3 tw:spec-md:px-4 tw:spec-md:py-3 tw:spec-sm:gap-2 tw:spec-sm:px-3 tw:spec-sm:py-2">
          <div className="tw:flex tw:items-center tw:gap-4 tw:spec-md:justify-between">
            <EyeOpenIcon 
              // `!` : `PublicRanking.css` blanchit tous les svg en sombre
              className="tw:size-8 tw:text-[#6b7280] tw:dark:text-stage-muted!" 
              onClick={toggleRoomCodeVisibility}
              style={{ cursor: 'pointer' }}
              {...{ title: isRoomCodeHidden ? "Afficher le code de la salle" : "Masquer le code de la salle" }}
            />
            <h2 className="tw:m-0 tw:text-[1.8rem] tw:font-bold tw:spec-sm:px-4 tw:spec-sm:py-2 tw:spec-xs:px-[0.8rem] tw:spec-xs:py-[0.4rem]">Salle {isRoomCodeHidden ? brand.name : roomCode}</h2>
            <div 
              className={cn(pillClass, 'tw:bg-[#e9ebf0] tw:text-ink tw:uppercase tw:transition-all tw:duration-200 tw:ease-[ease] tw:hover:scale-105 tw:hover:bg-[rgba(74,144,226,0.9)]! tw:hover:shadow-[0_4px_12px_rgba(74,144,226,0.3)] tw:active:scale-[0.98] tw:dark:bg-stage-raised tw:dark:text-ink-dark')}
              onClick={toggleQRModal}
              style={{ cursor: 'pointer' }}
              title="Afficher le QR Code"
            >
              Spectateur
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 256 256" fill="currentColor" style={{ marginLeft: '6px', verticalAlign: 'middle' }}>
                <path d="M104,40H56A16,16,0,0,0,40,56v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V56A16,16,0,0,0,104,40ZM56,104V56h48v48ZM200,40H152a16,16,0,0,0-16,16v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V56A16,16,0,0,0,200,40ZM152,104V56h48v48ZM104,136H56a16,16,0,0,0-16,16v48a16,16,0,0,0,16,16h48a16,16,0,0,0,16-16V152A16,16,0,0,0,104,136ZM56,200V152h48v48ZM144,144a8,8,0,0,1,8-8h16a8,8,0,0,1,0,16H152A8,8,0,0,1,144,144Zm72,0a8,8,0,0,1-8,8H192v16a8,8,0,0,1-16,0V144a8,8,0,0,1,8-8h24A8,8,0,0,1,216,144Zm0,48a8,8,0,0,1-8,8H184a8,8,0,0,1,0-16h16V168a8,8,0,0,1,16,0Zm-72,16a8,8,0,0,1,8-8h16a8,8,0,0,1,0,16H152A8,8,0,0,1,144,208Zm24-32a8,8,0,0,1-8,8h-8v24a8,8,0,0,1-16,0V176a8,8,0,0,1,8-8h16A8,8,0,0,1,168,176Z"/>
              </svg>
            </div>
          </div>
          
          <div className="tw:flex tw:items-center tw:gap-4 tw:spec-md:flex-wrap tw:spec-md:justify-between tw:spec-md:gap-2">
            <div className={cn(pillClass, 'tw:shrink-0 tw:whitespace-nowrap tw:border tw:border-solid tw:transition-all tw:duration-300 tw:ease-[ease]', gameStatus === 'paused'
              // Foncé en clair pour rester lisible au projecteur
              ? 'tw:border-[#d39e00] tw:bg-[#ffe9a8] tw:text-[#6f4e00] tw:dark:border-[rgba(255,193,7,0.3)] tw:dark:bg-[rgba(255,193,7,0.15)] tw:dark:text-warning'
              : 'tw:border-[rgba(40,167,69,0.3)] tw:bg-[rgba(40,167,69,0.15)] tw:text-success')}
            >
             {gameStatus === 'paused' ? '⏸️ En pause' : '▶️ En cours'}
            </div>
            <div className={cn(pillClass, 'tw:shrink-0 tw:whitespace-nowrap tw:bg-[rgba(0,123,255,0.1)] tw:text-brand tw:dark:bg-stage-raised tw:dark:text-ink-dark')}>
              {totalPlayers} joueur{totalPlayers > 1 ? 's' : ''}
            </div>
          </div>
        </div>
      </div>

      {/* NOUVEAU LAYOUT - 3 zones principales ; sur écran étroit, elles s'empilent et défilent ensemble */}
      <div className={cn(
        'tw:grid tw:min-h-0 tw:flex-1 tw:grid-cols-[1fr_700px] tw:grid-rows-[minmax(0,1fr)_200px] tw:gap-3 tw:overflow-hidden tw:spec-lg:grid-cols-[1fr_600px] tw:spec-md:grid-cols-1 tw:spec-md:grid-rows-[repeat(3,minmax(max-content,auto))] tw:spec-md:overflow-y-auto tw:spec-sm:gap-2',
        // La zone des lots s'ajuste à son texte pour laisser la place à la scène
        (hasTrack || isWho) && 'tw:spec-wide:grid-rows-[minmax(0,1fr)_auto]',
        isWho && 'tw:spec-wide:grid-cols-[minmax(0,1.42fr)_minmax(290px,1fr)]!',
      )}>
        
        {/* ZONE VERTE - Scène musicale ou attente */}
        <div className={cn(
          panelClass,
          'tw:[grid-column:1] tw:[grid-row:1] tw:flex tw:flex-col tw:items-center tw:justify-center tw:gap-2 tw:p-4 tw:spec-md:min-h-[180px] tw:spec-md:p-3 tw:spec-sm:min-h-[150px] tw:spec-sm:p-2 tw:spec-xs:min-h-[130px] tw:spec-xs:p-[0.4rem]',
          // La taille réelle des jaquettes ne doit pas élargir la colonne ni pousser le classement
          (hasTrack || isWho) && 'tw:relative tw:isolate tw:@container tw:overflow-hidden tw:spec-wide:min-w-0',
          isWho && 'tw:p-0! tw:spec-md:min-h-0',
        )}>
          {isWho ? (
            <WhoStage round={whoShown} paused={gameStatus === 'paused'} />
          ) : hasTrack ? (
            <SpectatorMusicStage
              key={trackKey}
              roomCode={roomCode}
              track={musicTrackInfo}
              oneLine={gameMode}
              lyricsWanted={roomOptions?.lyricsEnabled !== false && (lyricsSinging !== null || yearActive || (isStandard ? foundArtist || foundTitle : foundArtist && foundTitle))}
              wordByWord={roomOptions?.lyricsWordByWord !== false}
              artistRevealed={artistRevealed}
              titleRevealed={titleRevealed}
              spinning={gameStatus !== 'paused' && !buzzedBy && lyricsGap?.phase !== 'cut'}
              waiting={trackChangeCountdown !== null}
              gap={lyricsGap}
              singing={yearActive ? 'year' : lyricsSinging}
              year={yearShown}
            />
          ) : (
            <div className="tw:flex tw:h-full tw:min-h-0 tw:w-full tw:flex-col tw:items-center tw:justify-center tw:gap-4">
              <img className="tw:min-h-0 tw:max-h-[52vh] tw:w-[min(100%,520px)] tw:flex-[0_1_auto] tw:object-contain tw:animate-idle-float tw:spec-md:max-h-[12vh] tw:spec-md:shrink-0 tw:spec-md:compact:hidden" src={brandAssets.logo} alt={`Logo ${brand.name}`} />
              <div className="tw:w-3/5 tw:max-w-[400px] tw:rounded-[20px] tw:border-2 tw:border-dashed tw:border-[rgba(255,255,255,0.3)] tw:bg-[rgba(255,255,255,0.1)] tw:p-6 tw:text-center tw:dark:border-transparent tw:dark:bg-transparent tw:spec-md:w-4/5 tw:spec-md:max-w-[300px] tw:spec-md:p-5 tw:spec-sm:w-[90%] tw:spec-sm:max-w-[280px] tw:spec-sm:p-4 tw:spec-xs:w-[95%] tw:spec-xs:p-[0.8rem]">
                <h2 className="tw:mt-0 tw:mb-[0.8rem] tw:text-[1.4rem] tw:text-ink tw:dark:text-ink-dark tw:spec-md:text-[1.2rem] tw:spec-sm:mb-[0.6rem] tw:spec-sm:text-[1.1rem] tw:spec-xs:mb-2 tw:spec-xs:text-[1rem]">🎵 Blindtest en cours</h2>
                <p className="tw:mt-0 tw:text-[0.9rem] tw:leading-[1.4] tw:opacity-80 tw:spec-md:text-[0.85rem] tw:spec-sm:text-[0.8rem] tw:spec-xs:text-[0.75rem]">
                  {gameStatus === 'paused' 
                    ? 'La partie est actuellement en pause' 
                    : roomMusicProviderId(roomOptions)
                      ? 'En attente de la prochaine piste...'
                      : 'Les joueurs attendent la prochaine question'
                  }
                </p>
              </div>
            </div>
          )}
        </div>

        {/* ZONE ROUGE - Classement compact */}
        <div className={cn(panelClass, 'tw:[grid-column:2] tw:[grid-row:1/3] tw:flex tw:flex-col tw:overflow-hidden tw:spec-md:[grid-column:1] tw:spec-md:[grid-row:2]')}>
          <div className="tw:shrink-0 tw:border-0 tw:border-b tw:border-solid tw:border-[rgba(0,0,0,0.05)] tw:p-4 tw:dark:border-transparent tw:spec-md:p-3 tw:spec-sm:px-3 tw:spec-sm:py-2 tw:spec-tvshort:py-2">
            <h3 className="tw:m-0 tw:text-[1.1rem] tw:font-bold tw:dark:font-medium tw:spec-md:text-[1rem] tw:spec-sm:text-[0.95rem] tw:spec-xs:text-[0.9rem]">🏆 Classement temps réel</h3>
          </div>

          <div className="tw:min-h-0 tw:flex-1 tw:overflow-y-auto">
            <table className="tw:w-full tw:border-collapse">
              <thead>
                <tr>
                  <th className={cn(headClass, columns.rank, 'tw:text-center! tw:spec-sm:px-1 tw:spec-xs:px-[0.2rem]')}>Rang</th>
                  <th className={headClass}>Joueur</th>
                  <th className={cn(headClass, columns.score, 'tw:text-right! tw:text-brand')}>Score</th>
                  <th className={cn(headClass, columns.status, 'tw:text-center! tw:spec-sm:px-1 tw:spec-xs:px-[0.2rem]')}>Statut</th>
                </tr>
              </thead>
              <tbody>
                {sortedPlayers.slice(0, 11).map((player, index) => {
                  const scoreChange = scoreChanges[player.pseudo];
                  const isBuzzed = !isWho && player.pseudo === buzzedBy;
                  const isReady = player.connected && readyForWho.has(player.pseudo);
                  const positive = scoreChange?.type === 'positive';
                  // Le changement de score prime sur la pulsation du buzz
                  const rowClasses = cn(
                    scoreChange
                      ? (positive ? 'tw:bg-[rgba(40,167,69,0.15)] tw:animate-score-up' : 'tw:bg-[rgba(220,53,69,0.15)] tw:animate-score-down')
                      : isBuzzed && 'tw:bg-[rgba(220,53,69,0.15)] tw:animate-buzz-row',
                    isBuzzed && 'tw:border-l-4 tw:border-l-danger',
                  );
                  
                  return (
                    <tr key={player.pseudo} className={rowClasses}>
                      <td className={cn(cellClass, columns.rank)}>
                        {index < 3 ? (
                          <div className={cn(rankBadgeClass, 'tw:size-[30px] tw:text-[2rem] tw:spec-sm:size-[25px] tw:spec-sm:text-[1.1rem] tw:spec-tvshort:text-[1.4rem] tw:spec-tvshort:leading-[1.2]')}>
                            {index === 0 ? '🥇' : index === 1 ? '🥈' : '🥉'}
                          </div>
                        ) : (
                          <div className={cn(rankBadgeClass, 'tw:size-8 tw:bg-[rgba(0,0,0,0.1)] tw:text-[0.95rem] tw:dark:bg-transparent tw:dark:text-stage-muted tw:spec-sm:size-6 tw:spec-sm:text-[0.7rem] tw:spec-xs:size-5 tw:spec-xs:text-[0.65rem] tw:spec-tvshort:size-[26px]')}>{index + 1}</div>
                        )}
                      </td>
                      
                      <td className={cn(cellClass, 'tw:max-w-[150px] tw:overflow-hidden tw:text-ellipsis tw:whitespace-nowrap')}>
                        <div className="tw:flex tw:items-center tw:gap-2 tw:spec-sm:gap-[0.4rem]">
                          <span className="tw:spec-md:min-w-0 tw:spec-md:overflow-hidden tw:spec-md:text-ellipsis">{player.pseudo}</span>
                          {isReady && (
                            <span className="tw:shrink-0 tw:rounded-full tw:bg-[#d5f7e4] tw:px-2 tw:py-0.5 tw:text-xs tw:font-bold tw:text-[#15563a] tw:motion-safe:animate-lyrics-in tw:dark:bg-[#183d2e] tw:dark:text-[#b4f7d1]">Prêt</span>
                          )}
                          {isBuzzed && buzzedBy !== '' && (
                            <span className="tw:whitespace-nowrap tw:rounded-[10px] tw:border tw:border-solid tw:border-[rgba(220,53,69,0.3)] tw:bg-[rgba(220,53,69,0.15)] tw:px-[0.4rem] tw:py-[0.2rem] tw:text-[0.7rem] tw:font-semibold tw:text-danger tw:animate-buzz-pulse tw:spec-sm:px-[0.3rem] tw:spec-sm:py-[0.15rem] tw:spec-sm:text-[0.6rem]" title="A buzzé !">
                              🔴 A buzzé !
                            </span>
                          )}
                        </div>
                      </td>
                      
                      <td className={cn(cellClass, columns.score, 'tw:font-semibold tw:text-brand tw:dark:font-bold tw:dark:text-white tw:dark:tabular-nums')}>
                        <div className="tw:relative tw:flex tw:items-center tw:justify-end tw:gap-2">
                          <span className="tw:whitespace-nowrap tw:text-[1.3rem] tw:font-semibold tw:dark:font-bold tw:spec-md:text-[1rem] tw:spec-sm:text-[0.9rem] tw:spec-xs:text-[0.85rem] tw:spec-tvshort:text-[1.05rem]">{player.score}</span>
                          {scoreChange && (
                            <span className={cn(
                              'tw:absolute tw:top-1/2 tw:right-[-2.5rem] tw:z-[2] tw:whitespace-nowrap tw:rounded-[10px] tw:border-2 tw:border-solid tw:border-[rgba(255,255,255,0.3)] tw:px-2 tw:py-[0.2rem] tw:text-[0.9rem] tw:font-bold tw:text-white tw:opacity-0 tw:[transform:translateY(-50%)] tw:animate-score-indicator tw:spec-sm:right-[-2rem] tw:spec-sm:px-[0.4rem] tw:spec-sm:py-[0.15rem] tw:spec-sm:text-[0.8rem]',
                              positive ? 'tw:bg-[rgba(40,167,69,0.9)] tw:shadow-[0_2px_8px_rgba(40,167,69,0.4)]' : 'tw:bg-[rgba(220,53,69,0.9)] tw:shadow-[0_2px_8px_rgba(220,53,69,0.4)]',
                            )}>
                              {scoreChange.change > 0 ? '+' : ''}{scoreChange.change}
                            </span>
                          )}
                        </div>
                      </td>
                      
                      <td className={cn(cellClass, columns.status)}>
                        <div className="tw:inline-flex tw:size-6 tw:items-center tw:justify-center">
                          <div className={cn('tw:size-3 tw:rounded-full tw:transition-all tw:duration-300 tw:ease-[ease] tw:spec-xs:size-[10px]', player.connected ? 'tw:bg-success tw:shadow-[0_0_8px_rgba(40,167,69,0.5)]' : 'tw:bg-danger tw:opacity-60')}></div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                
                {hiddenCount > 0 && (
                  <tr>
                    <td colSpan={4} className={cn(cellClass, 'tw:dark:text-stage-muted')}>
                      <div>
                        <span>⋯</span>
                        <span>et {hiddenCount} autre{hiddenCount > 1 ? 's' : ''} joueur{hiddenCount > 1 ? 's' : ''}</span>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* ZONE VIOLETTE - Promo établissement */}
        <div className={cn(panelClass, 'tw:[grid-column:1] tw:[grid-row:2] tw:flex tw:items-center tw:justify-center tw:p-[0.8rem] tw:spec-md:[grid-row:3] tw:spec-md:min-h-[120px] tw:spec-md:p-2 tw:spec-sm:min-h-[100px] tw:spec-sm:p-[0.4rem] tw:spec-xs:min-h-20 tw:spec-xs:p-[0.3rem]')}>
          <div className="tw:flex tw:size-full tw:flex-col tw:items-center tw:justify-center tw:gap-4">
            <div className="tw:flex tw:w-full tw:flex-col tw:gap-[0.6rem] tw:spec-md:gap-2 tw:spec-sm:gap-[0.4rem]">
              <p 
                className={cn(promoClass, 'tw:border-[rgba(255,193,7,0.4)] tw:bg-[linear-gradient(135deg,rgba(255,193,7,0.2),rgba(255,152,0,0.2))] tw:[&_strong]:text-[#a14a00] tw:dark:[&_strong]:text-[#ffb020]')}
                dangerouslySetInnerHTML={{ __html: brand.promo.session }}
              />
              <p 
                className={cn(promoClass, 'tw:border-[rgba(40,167,69,0.4)] tw:bg-[linear-gradient(135deg,rgba(40,167,69,0.2),rgba(25,135,84,0.2))] tw:[&_strong]:text-[#146c2e] tw:dark:[&_strong]:text-[#2dc653]')}
                dangerouslySetInnerHTML={{ __html: brand.promo.monthly }}
              />
            </div>
          </div>
        </div>
        
      </div>

      {/* MODALE QR CODE : sous les écrans de buzz et de décompte, d'où un voile maison plutôt que `Modal` */}
      {isQRModalOpen && (
        <div className="tw:fixed tw:inset-0 tw:z-[1000] tw:flex tw:items-center tw:justify-center tw:bg-[rgba(0,0,0,0.8)] tw:backdrop-blur-[4px] tw:animate-modal-fade" onClick={closeQRModal}>
          <div className="tw:flex tw:max-h-[95dvh] tw:max-w-[95vw] tw:flex-col tw:overflow-hidden tw:rounded-card tw:border-2 tw:border-solid tw:border-[#ced4da] tw:bg-white tw:shadow-[0_20px_40px_rgba(0,0,0,0.3)] tw:animate-modal-slide tw:dark:border-line-dark tw:dark:bg-stage-surface tw:spec-md:m-4 tw:spec-md:max-h-[calc(100dvh-2rem)] tw:spec-sm:m-2 tw:spec-sm:max-h-[calc(100dvh-1rem)] tw:spec-sm:max-w-[98vw]" onClick={(e) => e.stopPropagation()}>
            <div className="tw:flex tw:shrink-0 tw:items-center tw:justify-between tw:border-0 tw:border-b tw:border-solid tw:border-[#ced4da] tw:bg-[rgba(0,0,0,0.02)] tw:px-8 tw:py-6 tw:dark:border-line-dark tw:dark:bg-[rgba(255,255,255,0.02)] tw:spec-md:px-6 tw:spec-md:py-4 tw:spec-sm:px-4 tw:spec-sm:py-3 tw:spec-wide:py-4">
              <h3 className="tw:m-0 tw:text-[1.25rem] tw:font-semibold tw:text-ink tw:dark:text-ink-dark tw:spec-md:text-[1.1rem] tw:spec-sm:text-[1rem]">QR Codes</h3>
              <div className="tw:flex tw:items-center tw:gap-1">
                <button
                  className={cn(
                    'tw:relative tw:size-10 tw:cursor-pointer tw:border-0 tw:bg-transparent tw:p-[0.6rem] tw:opacity-45 tw:transition-opacity tw:duration-200 tw:ease-[ease] tw:hover:opacity-90 tw:focus-visible:opacity-90',
                    // Barre oblique : QR Code WiFi masqué
                    isWifiQRHidden && "tw:after:absolute tw:after:top-1/2 tw:after:left-[20%] tw:after:w-[60%] tw:after:border-0 tw:after:border-t-2 tw:after:border-solid tw:after:border-ink-soft tw:after:content-[''] tw:after:[transform:rotate(-45deg)] tw:dark:after:border-ink-soft-dark",
                  )}
                  onClick={toggleWifiQR}
                  title={isWifiQRHidden ? "Afficher le QR Code WiFi" : "Masquer le QR Code WiFi"}
                  aria-label={isWifiQRHidden ? "Afficher le QR Code WiFi" : "Masquer le QR Code WiFi"}
                >
                  <img className="tw:size-full tw:grayscale" src={wifiIcon} alt="" />
                </button>
                <button className="tw:flex tw:size-10 tw:cursor-pointer tw:items-center tw:justify-center tw:rounded-lg tw:border-0 tw:bg-transparent tw:p-2 tw:text-[1.5rem] tw:leading-none tw:text-ink-soft tw:transition-all tw:duration-200 tw:ease-[ease] tw:hover:scale-110 tw:hover:bg-[rgba(220,53,69,0.1)] tw:hover:text-danger tw:dark:text-ink-soft-dark tw:dark:hover:text-danger" onClick={closeQRModal}>
                  ✕
                </button>
              </div>
            </div>
            <div className="tw:flex tw:min-h-0 tw:flex-col tw:items-center tw:gap-10 tw:overflow-y-auto tw:p-10 tw:spec-md:gap-6 tw:spec-md:p-6 tw:spec-sm:p-[1.2rem] tw:spec-wide:gap-6 tw:spec-wide:py-6">
              <div className="tw:flex tw:flex-row tw:flex-wrap tw:items-start tw:justify-center tw:gap-16 tw:spec-md:gap-8 tw:spec-sm:flex-col">
                {/* Un encadré par code, pour qu'on ne scanne pas l'un pour l'autre */}
                <div className={cn(qrItemClass, 'tw:border-t-brand')}>
                  <QRCodeSVG 
                    value={`${window.location.origin}/?room=${roomCode}`}
                    size={512}
                    level="H"
                    includeMargin={false}
                    className={qrCodeClass}
                    style={{ padding: '12px', background: 'white' }}
                    imageSettings={{
                      src: brandAssets.logo,
                      height: 150,
                      width: 150,
                      excavate: true,
                    }}
                  />
                  <p className={qrLabelClass}>Rejoindre la partie</p>
                </div>
                {!isWifiQRHidden && (
                  <div className={cn(qrItemClass, 'tw:border-t-success')}>
                    <QRCodeSVG 
                      value={getWifiQRString()}
                      size={512}
                      level="H"
                      includeMargin={false}
                      className={qrCodeClass}
                      style={{ padding: '12px', background: 'white' }}
                      imageSettings={{
                        src: wifiIcon,
                        height: 120,
                        width: 120,
                        excavate: true,
                      }}
                    />
                    <p className={qrLabelClass}>Se connecter au Wi-Fi</p>
                  </div>
                )}
              </div>
              <div className="tw:mt-2 tw:text-center tw:text-[1.3rem] tw:font-medium tw:text-ink tw:dark:text-ink-dark tw:spec-md:text-[1rem]">
                Code de la salle : <span className="tw:ml-2 tw:inline-block tw:whitespace-nowrap tw:rounded-md tw:border tw:border-solid tw:border-[rgba(74,144,226,0.2)] tw:bg-[rgba(74,144,226,0.1)] tw:px-2 tw:py-[0.2rem] tw:text-[1.25em] tw:font-bold tw:tracking-[0.15em] tw:text-brand tw:shadow-[0_4px_12px_rgba(74,144,226,0.3)] tw:dark:border-[rgba(74,144,226,0.3)] tw:dark:bg-[rgba(74,144,226,0.15)] tw:dark:text-white">{roomCode}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      <FadeOut>
        {!isWho && (verdict || buzzedBy) ? (
          <BuzzOverlay
            buzzedBy={buzzedBy}
            verdict={verdict}
            rank={spotlightIndex + 1}
            score={sortedPlayers[spotlightIndex]?.score}
          />
        ) : null}
      </FadeOut>

      {roomOptions?.yearGame && hasTrack && <YearRevealOverlay key={trackKey} round={yearShown} />}
      {whoShown && <WhoRevealOverlay key={`${whoShown.id}:${whoShown.number}`} round={whoShown} />}

      {/* ✅ COUNTDOWN OVERLAY - Décompte changement de piste */}
      <FadeOut>
        {!isWho && trackChangeCountdown !== null ? <CountdownOverlay count={trackChangeCountdown} /> : null}
      </FadeOut>
    </div>
  );
}

export default SpectatorView;

