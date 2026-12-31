import type { Player, Players, RoomOptions, Track } from '../../../types/game';
import React, { useState, useEffect, useRef, useEffectEvent, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import * as Dialog from '@radix-ui/react-dialog';
import * as Tooltip from '@radix-ui/react-tooltip';
import { 
  ExclamationTriangleIcon, 
  BellIcon, 
  CheckIcon, 
  UpdateIcon,
  ExitIcon,
  LightningBoltIcon,
  ChevronUpIcon, // Ajouter pour l'indicateur
  ChevronDownIcon // Ajouter pour l'indicateur
} from '@radix-ui/react-icons';

import MusicTrackDisplay from '../MusicTrackDisplay/MusicTrackDisplay';
import LyricsGap from '../../shared/LyricsGap';
import RoundClock from '../../shared/RoundClock';
import YearPicker from '../YearPicker/YearPicker';
import { useLyricsRound, useWhoRound, useYearRound } from '../../../hooks/useGameRound';
import WhoPlayer from '../WhoPlayer/WhoPlayer';
import { roomMusicProviderId, subscribeToTrackChanges } from '../../../services/music/roomMusic';
import { useNotification } from '../../../contexts/NotificationContext';
import { useServerTimeContext } from '../../../contexts/ServerTimeContext';
import TimeSyncWarning from '../../common/TimeSyncWarning/TimeSyncWarning';
import { brand } from '../../../config/brand';
import { enterFullscreen, exitFullscreen } from '../../../utils/fullscreen';
import { 
  getSocket, 
  joinRoom, 
  on, 
  off, 
  buzz, 
  initializeSocket,
} from '../../../services/socket/socketService';
import { useSocketError } from '../../../hooks/useSocketError';
import { useSocketStatus } from '../../../hooks/useSocketStatus';
import Button, { buttonClass } from '../../ui/Button';
import Card from '../../ui/Card';
import Modal from '../../ui/Modal';
import Podium, { standing } from '../../ui/Podium';
import { cn } from '../../ui/cn';

// `client-view` reste le crochet de la coque (styles/base.css) et de client.css.
// Le buzzer grandit avec le téléphone ; sur les petits écrans il se resserre pour laisser le morceau visible.
const viewClass = 'client-view tw:box-border tw:flex tw:w-full tw:flex-col tw:items-center tw:overflow-hidden tw:pb-2.5 tw:max-[769px]:pb-2 tw:[--buzzer:clamp(200px,min(72vw,calc((100dvh_-_430px)/1.12)),300px)] tw:compact:[--buzzer:160px] tw:[--ranking-height:60px] tw:max-[769px]:[--ranking-height:55px] tw:max-[481px]:[--ranking-height:45px] tw:max-[351px]:[--ranking-height:50px]';

const centeredScreenClass = 'tw:flex tw:min-h-0 tw:flex-1 tw:flex-col tw:items-center tw:justify-center tw:p-8 tw:text-center';
const screenTitleClass = 'tw:mt-0 tw:mb-4 tw:text-2xl tw:leading-tight tw:font-semibold';
const connectingStatusClass = 'tw:mt-4 tw:flex tw:items-center tw:gap-2 tw:rounded-lg tw:px-5 tw:py-3';

// Les fenêtres sans bouton de fermeture à l'origine n'en gagnent pas un
const noCloseButton = 'tw:[&_button[aria-label=Fermer]]:hidden';
// Message seul : pas de marge sous le dernier paragraphe
const messageModalClass = cn(noCloseButton, 'tw:[&_p]:mb-0');
const dialogIconClass = 'tw:inline-block tw:size-6 tw:shrink-0 tw:align-middle';

const tooltipClass = 'tw:z-[1002] tw:max-w-[300px] tw:rounded-md tw:bg-[#333] tw:px-3 tw:py-2 tw:text-[0.85rem] tw:leading-[1.4] tw:text-white tw:shadow-[0_4px_12px_rgba(0,0,0,0.2)] tw:animate-[fade-in_0.2s_ease]';

// Les deux blocs qui encadrent le buzzer et se partagent la hauteur libre
const balanceClass = 'tw:[transition:flex-grow_0.3s_ease-in-out,flex-basis_0.3s_ease-in-out]';

const ringClass = 'tw:pointer-events-none tw:absolute tw:top-0 tw:left-0 tw:z-[1] tw:size-full tw:-rotate-90';const ringTrackClass = 'tw:fill-none tw:[stroke-width:8px]';
const ringProgressClass = 'tw:fill-none tw:[stroke-width:8px] tw:[stroke-linecap:round] tw:[stroke-dasharray:659.73] tw:[stroke-dashoffset:659.73] tw:animate-[client-countdown-fill_2.95s_linear_forwards]';

// `:hover` sans la variante `hover:` : elle ignorerait le tactile, où le buzzer réagit aussi à l'appui
const buzzerClass = 'tw:relative tw:z-[2] tw:m-0 tw:flex tw:size-[var(--buzzer)] tw:flex-col tw:items-center tw:justify-center tw:overflow-hidden tw:rounded-full tw:border-0 tw:bg-transparent tw:font-bold tw:text-white tw:[transition:all_0.3s_ease]';
const buzzerStateClass = {
  // Le halo et la « respiration » n'ont de sens que quand on peut buzzer
  active: cn(
    'tw:cursor-pointer tw:bg-[linear-gradient(145deg,#ff3a4c,#ff5a69)]',
    'tw:shadow-[0_8px_16px_rgba(255,58,76,0.3),inset_0_-2px_6px_rgba(255,255,255,0.2)]',
    'tw:max-[769px]:shadow-[0_12px_24px_rgba(255,58,76,0.4),inset_0_-2px_8px_rgba(255,255,255,0.3)]',
    'tw:max-[481px]:shadow-[0_15px_30px_rgba(255,58,76,0.45),inset_0_-3px_10px_rgba(255,255,255,0.3)]',
    'tw:max-[481px]:animate-[client-breathe_2s_infinite] tw:max-[481px]:[&:hover:enabled]:animate-none',
    'tw:[&:hover:enabled:not(:active)]:[transform:scale(1.05)_translateY(-5px)]',
    'tw:[&:hover:enabled:not(:active)]:shadow-[0_12px_24px_rgba(255,58,76,0.4),inset_0_-2px_8px_rgba(255,255,255,0.3)]',
    'tw:enabled:active:[transform:scale(0.98)]',
    'tw:enabled:active:shadow-[0_4px_12px_rgba(255,58,76,0.3),inset_0_-2px_6px_rgba(255,255,255,0.1)]',
    "tw:after:absolute tw:after:-inset-[15px] tw:after:-z-1 tw:after:rounded-full tw:after:content-[''] tw:after:bg-[radial-gradient(circle,rgba(255,58,76,0.2)_0%,rgba(255,58,76,0)_70%)]",
  ),
  disabled: 'tw:cursor-not-allowed tw:bg-[linear-gradient(145deg,#a3a3a3,#b0b0b0)] tw:dark:bg-[linear-gradient(145deg,#3a4560,#2a354e)] tw:shadow-[0_4px_12px_rgba(0,0,0,0.1)]',
  paused: 'tw:cursor-not-allowed tw:bg-[linear-gradient(145deg,#a8a8a8,#b8b8b8)] tw:dark:bg-[linear-gradient(145deg,#3a4560,#2a354e)] tw:shadow-[0_4px_12px_rgba(0,0,0,0.1)]',
  buzzing: 'tw:cursor-wait tw:bg-[linear-gradient(145deg,#ff8c42,#ff6b1a)] tw:shadow-[0_4px_12px_rgba(255,140,66,0.4)] tw:animate-[client-buzzing_1s_infinite_ease-in-out]',
  // Mêmes codes que le grand écran : violet pour « Préparez-vous », orange pour le buzz
  countdown: 'tw:cursor-not-allowed tw:bg-[linear-gradient(145deg,#a24bd1,#5b21b6)] tw:shadow-[0_4px_12px_rgba(162,75,209,0.4)]',
};
// Bandeau d'état : remonté et mis à l'échelle du buzzer, sinon le rond rogne le texte
const buttonStatusClass = 'tw:absolute tw:inset-x-0 tw:bottom-0 tw:pt-1 tw:pb-[max(18px,calc(var(--buzzer)*0.1))] tw:text-center tw:text-[length:clamp(0.75rem,calc(var(--buzzer)*0.065),1.1rem)] tw:font-medium tw:leading-tight';

const headerGroupClass = 'tw:flex tw:items-center tw:gap-3 tw:max-[481px]:gap-[0.3rem]';
const pillClass = 'tw:shrink-0 tw:whitespace-nowrap';

// Colonnes à largeur fixe : seul le pseudo se tronque, « Score » et « Statut » gardent leur largeur
const headCellClass = 'tw:border-0 tw:border-b tw:border-solid tw:border-[rgba(0,0,0,0.1)] tw:p-1 tw:align-middle tw:text-[0.7rem] tw:font-semibold tw:whitespace-nowrap tw:text-[#666] tw:uppercase tw:dark:border-[#333e59] tw:dark:bg-[#232e46] tw:dark:text-[#aaa]';
const cellClass = 'tw:border-0 tw:border-b tw:border-solid tw:border-[rgba(0,0,0,0.05)] tw:px-1 tw:py-[0.2rem] tw:align-middle tw:text-[0.85rem] tw:leading-[1.2] tw:dark:border-[#333e59]';
const rankClass = 'tw:inline-flex tw:h-[22px] tw:items-center tw:justify-center tw:rounded-full tw:font-semibold';
const playerStatusClass = 'tw:inline-flex tw:size-[22px] tw:items-center tw:justify-center tw:rounded-full';

const finalHeadClass = 'tw:sticky tw:top-0 tw:z-[1] tw:border-0 tw:border-b tw:border-solid tw:border-line tw:bg-white tw:px-3 tw:py-2 tw:text-left tw:font-semibold tw:max-[577px]:px-2 tw:max-[577px]:text-[0.9rem] tw:dark:border-[#2c374a] tw:dark:bg-surface-dark';
const finalCellClass = 'tw:border-0 tw:border-b tw:border-solid tw:border-line tw:px-3 tw:py-2 tw:break-words tw:max-[577px]:px-2 tw:max-[577px]:py-1.5 tw:max-[577px]:text-[0.9rem] tw:dark:border-[#2c374a]';

function ClientView({ setActiveRoomCode }: { setActiveRoomCode: (code: string | null) => void }) {
  // Contextes
  // Correction: utiliser les fonctions spécifiques du contexte
  const { success, error, warning, info } = useNotification();
  const { timeOffset, isSynced, syncQuality } = useServerTimeContext();
  
  // Effect Events pour les notifications (React 19.2)
  // Une fois la salle fermée, plus rien ne doit s'afficher par-dessus le classement final
  const endModalRef = useRef(false);
  const onSuccess = useEffectEvent((message) => {
    if (!endModalRef.current) success(message);
  });

  const onError = useEffectEvent((message) => {
    if (!endModalRef.current) error(message);
  });

  const onWarning = useEffectEvent((message) => {
    if (!endModalRef.current) warning(message);
  });

  const onInfo = useEffectEvent((message) => {
    if (!endModalRef.current) info(message);
  });
  
  // Effect Event pour vérifier et activer le buzzer (toujours les dernières valeurs)
  const checkAndActivateBuzzer = useEffectEvent((notify = false) => {
    const trackFullyFound = 
      (roomOptions?.roomType === 'Standard' && (foundArtist || foundTitle)) ||
      (roomOptions?.roomType === 'Titre/Artiste' && foundArtist && foundTitle);
    
    if (!gamePaused && !trackFullyFound) {
      setIsDisabled(false);
      if (notify) onInfo('Le buzzer est à nouveau disponible');
    }
  });
  
  // Effect Event pour la connexion/reconnexion à la salle (toujours les dernières valeurs)
  const connectToRoomAndUpdateState = useEffectEvent(() => {
    if (!roomCode || !pseudo || roomClosedRef.current || !socket.connected) return;

    // Vérifier d'abord si l'utilisateur a été expulsé
    if (localStorage.getItem('kicked_from_' + roomCode) === 'true') {
      onError('Vous avez été expulsé de cette salle par l\'administrateur.');
      navigateToHome();
      return;
    }
  
    const socketId = socket.id;
    const attempt = `${socketId}:${roomCode}:${pseudo}`;
    if (joiningRoomRef.current === attempt) return;
    joiningRoomRef.current = attempt;

    joinRoom(roomCode, pseudo).then(response => {
      if (socket.id !== socketId || joiningRoomRef.current !== attempt) return;
      if (response && response.error) {
        setRoomError(response.error);
        onError(response.error);
      } else if (response) {
        // Mettre à jour l'état de pause et de présence admin en fonction de la réponse du serveur
        if (response.paused !== undefined) {
          setGamePaused(response.paused);
          
          // Si la partie est en pause, désactiver le buzzer
          if (response.paused) {
            setIsDisabled(true);
          }
        }
        
        // Mettre à jour la présence de l'admin si l'information est disponible
        if (response.adminPresent !== undefined) {
          setAdminPresent(response.adminPresent);
          setShowAdminMissingDialog(!response.adminPresent);
        }

        // Reprendre une pénalité en cours (rechargement ou reconnexion)
        setPenalty(response.penalty ? { ...response.penalty, since: Date.now() } : null);

        // --- Initialisation Spotify à la connexion ---
        const receivedOptions = response.options || {};
        setRoomOptions(receivedOptions);
        //console.log("[ClientView] Options de salle reçues à l'init:", receivedOptions);

        let initialArtistFound = false;
        let initialTitleFound = false;
        if (roomMusicProviderId(receivedOptions) && response.currentTrack) {
          //console.log("[ClientView] Piste actuelle reçue à l'init:", response.currentTrack);
          setMusicTrackInfo(response.currentTrack);
          initialArtistFound = response.artistFound || false;
          initialTitleFound = response.titleFound || false;
          setFoundArtist(initialArtistFound);
          setFoundTitle(initialTitleFound);
        } else {
          // S'il n'y a pas de piste actuelle, on réinitialise
          setMusicTrackInfo(null);
          setFoundArtist(false);
          setFoundTitle(false);
        }

        // Déterminer si la piste est déjà trouvée initialement
        const initialTrackFullyFound =
          (receivedOptions?.roomType === 'Standard' && (initialArtistFound || initialTitleFound)) ||
          (receivedOptions?.roomType === 'Titre/Artiste' && initialArtistFound && initialTitleFound);

        // Mettre à jour qui avait buzzé si l'info est là
        const firstBuzzData = response.firstBuzzPlayer || response.buzzedBy; // Utiliser la donnée la plus récente
        setBuzzedBy(firstBuzzData || '');
        setShowBuzzedDialog(!!firstBuzzData);
        setFirstBuzzer(firstBuzzData || null); // Garder une trace du premier buzzer

        // ✅ CORRECTION : Si un délai de changement de track est encore actif, l'appliquer EN PREMIER
        if (response.trackChangeDelayRemaining > 0) {
          //console.log(`[ClientView] 🔴 DÉLAI DÉTECTÉ: ${response.trackChangeDelayRemaining}ms restants`);
          // Désactiver le buzzer et lancer le countdown visuel
          resetLocalBuzzerState(false, response.trackChangeDelayRemaining);
          const secondsRemaining = Math.ceil(response.trackChangeDelayRemaining / 1000);
          onInfo(`Buzzer disponible dans ${secondsRemaining} seconde${secondsRemaining > 1 ? 's' : ''}...`);
        } else {
          //console.log("[ClientView] ✅ Pas de délai en cours, activation normale");
          // Ajuster isDisabled seulement si pas de délai en cours: désactiver si pause OU qqn a buzzé OU piste déjà trouvée
          setIsDisabled(response.paused || !!firstBuzzData || initialTrackFullyFound);
        }
        // --- Fin Initialisation Spotify ---
                 
        if (response.players) {
          setPlayers(response.players);
          playersRef.current = response.players;
        }

        // --- Marquer comme "joined" SEULEMENT MAINTENANT (tout à la fin) ---
        setJoined(true); // Déclenche le rendu de la vue principale
        setActiveRoomCode(roomCode);
        setRoomError('');
        if (!receivedOptions.whoGame) onSuccess(`Vous avez rejoint la salle ${roomCode}`);
        // -------------------------------------------------------------------
      }
    }).catch((err) => {
      if (socket.id !== socketId || joiningRoomRef.current !== attempt) return;
      // Le motif du refus (pseudo pris, salle fermée…) dit au joueur quoi faire
      setRoomError(err.message);
      onError(err.message);
    }).finally(() => {
      if (joiningRoomRef.current === attempt) joiningRoomRef.current = null;
    });
  });
  
  // Navigation et paramètres URL
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  
  // Récupération des paramètres depuis l'URL ou localStorage
  const paramRoomCode = searchParams.get('roomCode') || localStorage.getItem('roomCode') || '';
  const paramPseudo = searchParams.get('pseudo') || localStorage.getItem('pseudo') || '';
  
  // États pour la gestion de la salle
  const [roomCode, setRoomCode] = useState(paramRoomCode);
  const [pseudo, setPseudo] = useState(paramPseudo);
  const [joined, setJoined] = useState(false);
  const [players, setPlayers] = useState<Players>({});
  const [scoreChanged, setScoreChanged] = useState(false);
  const [scoreIncreased, setScoreIncreased] = useState(true); // true pour positif, false pour négatif
  const prevScore = useRef(0);
  const playersRef = useRef<Players>({});
  
  // États pour le buzzer et le jeu
  const [buzzedBy, setBuzzedBy] = useState('');
  const [gamePaused, setGamePaused] = useState(false);
  const [isDisabled, setIsDisabled] = useState(false);
  const [isBuzzing, setIsBuzzing] = useState(false); // ✅ ANTISPAM STATE
  const [adminPresent, setAdminPresent] = useState(true);
  const [trackChangeCountdown, setTrackChangeCountdown] = useState(null); // ✅ Décompte changement de piste (en secondes)
  const [penalty, setPenalty] = useState<{ remainingMs: number; duration: number; isPenalty: boolean; frozen: boolean; since: number } | null>(null);
  const [penaltySecondsLeft, setPenaltySecondsLeft] = useState(0);
  
  // États pour les modales et erreurs
  const [showAdminMissingDialog, setShowAdminMissingDialog] = useState(false);
  const [showBuzzedDialog, setShowBuzzedDialog] = useState(false);
  const [showFinalRanking, setShowFinalRanking] = useState(false);
  const [finalPlayers, setFinalPlayers] = useState<Player[]>([]);
  const [roomClosed, setRoomClosed] = useState(false);
  const [roomError, setRoomError] = useState('');
  const [isRankingExpanded, setIsRankingExpanded] = useState(false); // État pour le classement
  
  // Références
  const roomClosedRef = useRef(false);
  const joiningRoomRef = useRef<string | null>(null);
  const adminWasAbsentRef = useRef(false);
  const lastAdminDisconnectRef = useRef<number | false>(false);
  const lastPauseEventRef = useRef(false);
  const buzzerDelayActiveRef = useRef(false); // ✅ Track si un délai de buzzer est en cours
  
  // Socket
  const socket = getSocket();
  const isConnected = useSocketStatus();
  const socketError = useSocketError();

  // États Spotify
  const [musicTrackInfo, setMusicTrackInfo] = useState<Track | null>(null);
  const [foundArtist, setFoundArtist] = useState(false);
  const [foundTitle, setFoundTitle] = useState(false);
  const [roomOptions, setRoomOptions] = useState<RoomOptions>({ roomType: 'Standard', spotifyEnabled: false }); // Options de la salle
  const [firstBuzzer, setFirstBuzzer] = useState(null);

  // Ajouter un state pour la connexion réseau
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  // Fonction pour revenir à l'accueil
  const navigateToHome = () => {
    if (joined && roomCode && pseudo) {
      socket.emit('leave_room', { roomCode, pseudo });
    }
    
    setJoined(false);
    navigate('/', { replace: true });
  };

  // La pénalité prime sur tout ce qui réactive le buzzer (reprise, jugement d'un autre) ; seul le serveur la lève
  const lyricsRound = useLyricsRound(socket);
  const yearRound = useYearRound(socket);
  const whoRound = useWhoRound(socket);
  const whoPhase = roomOptions?.whoGame ? whoRound?.phase : undefined;
  const whoRoundId = whoRound?.id;
  const whoTrackNumber = whoRound?.number;
  const clientBody = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (whoPhase !== 'guessing' && whoPhase !== 'revealed') return;
    setIsRankingExpanded(false);
    clientBody.current?.scrollTo(0, 0);
  }, [whoPhase, whoRoundId, whoTrackNumber]);
  const yearShown = !!roomOptions?.yearGame && !!musicTrackInfo && yearRound?.phase !== 'unavailable';
  const lyricsPending = !!roomOptions?.lyricsGame && !!musicTrackInfo && !foundArtist && !foundTitle;
  const waitingForCut = lyricsPending && lyricsRound?.phase !== 'cut' && lyricsRound?.phase !== 'unavailable';
  const lyricsShown = !!roomOptions?.lyricsGame && !!musicTrackInfo && (lyricsRound?.phase === 'revealed' || (lyricsPending && lyricsRound?.phase === 'cut'));
  const buzzerDisabled = isDisabled || penalty !== null || waitingForCut;
  const gameMode = roomOptions?.lyricsGame ? 'Finis les paroles' : roomOptions?.yearGame ? 'Quelle année ?' : undefined;

  // Fonction pour buzzer (CORRIGÉE avec support touch optimisé)
const handleBuzz = (e) => {
  // ✅ Sur mobile/tactile : empêcher le click émulé (évite double déclenchement)
  if (e && e.type === 'touchstart') {
    e.preventDefault();
  }

  // ✅ ANTISPAM : Bloquer si un buzz est déjà en cours
  if (!socket.connected || joiningRoomRef.current || isBuzzing) {
    console.log('🚫 Buzz ignoré: déjà en cours d\'envoi');
    return;
  }

  // 1. Calculer si la piste est trouvée AU MOMENT du clic
  const trackFullyFound =
    (roomOptions?.roomType === 'Standard' && (foundArtist || foundTitle)) ||
    (roomOptions?.roomType === 'Titre/Artiste' && foundArtist && foundTitle);

  // ---> CORRECTION : Vérifier SI LA PISTE EST TROUVÉE EN PREMIER <---
  if (trackFullyFound && !gamePaused) {
    onWarning('La piste a déjà été trouvée !');
    return; // Arrêter ici, ne pas envoyer de buzz
  }
  // ----------------------------------------------------------------

  // 2. Vérifier si le bouton est désactivé pour une AUTRE raison (pénalité, autre joueur a buzzé, jeu en pause)
  if (buzzerDisabled || gamePaused) {
    // Si désactivé pour une autre raison, ne rien faire (le bouton est juste inactif)
    // Le cas trackFullyFound est déjà géré au-dessus.
    // Le cas gamePaused est aussi implicitement géré ici et dans l'attribut 'disabled' du bouton.
    return;
  }

  // 3. Si le bouton N'EST PAS désactivé ET que la piste N'EST PAS trouvée, envoyer le buzz
  if (socket && joined) { // gamePaused et isDisabled sont déjà vérifiés
    // ✅ ANTISPAM : Activer le flag de buzz en cours
    setIsBuzzing(true);
    console.log('📤 Envoi du buzz...');
    
    // Désactiver immédiatement pour éviter double-clic (pendant l'attente de la réponse serveur)
    setIsDisabled(true);

    buzz(roomCode, pseudo, (response) => {
      // ❌ NE PAS LIBÉRER isBuzzing ICI : Trop tôt, permet le spam pendant période de grâce
      // ✅ isBuzzing sera libéré seulement quand un événement 'buzzed' ou 'reset_buzzer' arrive
      
      if (response && response.error) {
        // En cas d'erreur, on peut libérer isBuzzing car le buzz n'a pas été accepté
        setIsBuzzing(false);
        
        // Gérer les erreurs de buzz (trop tard, etc.)
        if (response.lateAttempt) {
          if (response.buzzedBy) {
            setBuzzedBy(response.buzzedBy);
            setShowBuzzedDialog(true);
          }
        } else {
          onError(response.error);
          // Réactiver SEULEMENT si l'erreur n'est pas "late" ET que la piste n'est PAS trouvée
          // Recalculer trackFullyFound au cas où l'état aurait changé très vite
          const currentTrackFullyFound =
            (roomOptions?.roomType === 'Standard' && (foundArtist || foundTitle)) ||
            (roomOptions?.roomType === 'Titre/Artiste' && foundArtist && foundTitle);
          if (!currentTrackFullyFound) {
             setIsDisabled(false); // Réactiver si l'erreur n'empêche pas de rebuzzer plus tard
          }
        }
      }
      // ✅ Si le buzz réussit ({ received: true }), NE PAS libérer isBuzzing
      // Attendre l'événement 'buzzed' qui indiquera que le gagnant a été désigné
    });
  }
};

  // Fonction pour fermer la modale et retourner à l'accueil
  const handleCloseFinalRanking = () => {
    setShowFinalRanking(false);
    localStorage.removeItem('roomCode');
    navigate('/');
  };

  // Fonction pour réinitialiser l'état local du buzzer
  const resetLocalBuzzerState = (notify = false, delay = 0) => {
    setBuzzedBy('');
    setShowBuzzedDialog(false);
    
    // Si délai demandé, désactiver immédiatement puis réactiver après le délai
    if (delay > 0) {
      setIsDisabled(true);
      buzzerDelayActiveRef.current = true; // ✅ Activer le flag de délai
      
      // ✅ Initialiser le décompte pour changement de piste (en secondes)
      const delaySeconds = Math.ceil(delay / 1000);
      setTrackChangeCountdown(delaySeconds);
      
      // ✅ Mettre à jour le décompte chaque seconde
      const countdownInterval = setInterval(() => {
        setTrackChangeCountdown((prev) => {
          if (prev === null || prev <= 1) {
            clearInterval(countdownInterval);
            return null;
          }
          return prev - 1;
        });
      }, 1000);
      
      setTimeout(() => {
        buzzerDelayActiveRef.current = false; // ✅ Désactiver le flag
        setTrackChangeCountdown(null); // ✅ Reset le décompte
        clearInterval(countdownInterval); // ✅ Nettoyer l'interval
        // ✅ CORRECTION : Vérifier que le jeu n'est PAS en pause avant de réactiver
        checkAndActivateBuzzer(notify); // ✅ Effect Event = toujours les dernières valeurs
      }, delay);
    } else {
      // Activation immédiate (comportement original)
      setTrackChangeCountdown(null);
      checkAndActivateBuzzer(notify);
    }
  };

  useEffect(() => {
    if (!penalty) {
      setPenaltySecondsLeft(0);
      return;
    }
    const tick = () => {
      const elapsed = penalty.frozen ? 0 : Date.now() - penalty.since;
      setPenaltySecondsLeft(Math.max(0, Math.ceil((penalty.remainingMs - elapsed) / 1000)));
    };
    tick();
    if (penalty.frozen) return;
    const interval = setInterval(tick, 200);
    return () => clearInterval(interval);
  }, [penalty]);

  // Scroll en haut de page au montage du composant
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []); // Se déclenche uniquement au montage

  // Configuration des écouteurs d'événements socket
  useEffect(() => {
    // ✅ Si pas de socket, l'initialiser UNE SEULE FOIS
    if (!socket) {
      initializeSocket();
      // Sortir et attendre le prochain rendu quand socket sera disponible
      return;
    }
    
    // ✅ Si socket non connectée, ne pas configurer les listeners
    // Ils seront configurés lors de la prochaine exécution du useEffect
    if (!socket.connected) {
      return;
    }
  
    // Fonctions utilitaires pour les actions communes
    const resetBuzzerState = (showNotification = true) => {
      setBuzzedBy('');
      setShowBuzzedDialog(false);
      setIsBuzzing(false); // ✅ Libérer isBuzzing : le buzzer est réinitialisé
      
      if (showNotification) {
        onInfo('Le buzzer est à nouveau disponible');
      }
    };
  
    const handleGamePauseState = (isPaused, message = null) => {
      setGamePaused(isPaused);
      
      if (isPaused) {
        setIsDisabled(true);
        if (message) onInfo(message);
      } else {
        if (!buzzedBy) {
          setIsDisabled(false);
        }
        if (message) onInfo(message);
      }
    };
  
    const onBuzzed = (data) => {
      if (!data || !data.buzzedBy) return;
      
      setBuzzedBy(data.buzzedBy);
      setShowBuzzedDialog(true);
      setIsDisabled(true);
      setIsBuzzing(false); // ✅ Libérer isBuzzing : un gagnant a été désigné
      
      if (!data.restored && data.buzzedBy !== pseudo) {
        onWarning(`${data.buzzedBy} a buzzé en premier`);
      }
    };
  
    const onBuzzerReset = () => {
      resetBuzzerState(false); // Ne pas afficher de notification
    };
  
    const onBuzzCleared = () => {
      resetBuzzerState();
      
      if (!gamePaused) {
        setIsDisabled(false);
      }
    };
  
    const onBuzzerDisabled = ({ duration, isPenalty }) => {
      setIsDisabled(true);
      resetBuzzerState(false);
      setPenalty({ remainingMs: duration, duration, isPenalty, frozen: false, since: Date.now() });
      
      onError(`Buzzer désactivé pendant ${duration/1000} secondes`);
    };

    // Le serveur fige le décompte tant qu'un joueur a la main
    const onPenaltyState = (state) => {
      setPenalty({ ...state, since: Date.now() });
    };

    const onBuzzerEnabled = () => {
      setPenalty(null);
      const trackFullyFound = 
        (roomOptions?.roomType === 'Standard' && (foundArtist || foundTitle)) ||
        (roomOptions?.roomType === 'Titre/Artiste' && foundArtist && foundTitle);
      
      // Ne réactiver que si la piste n'est pas trouvée et le jeu n'est pas en pause
      if (!trackFullyFound && !gamePaused) {
        setIsDisabled(false);
        onSuccess('Le buzzer est à nouveau disponible');
      }
    };
  
    const onUpdatePlayers = (updatedPlayers: Players) => {
      setPlayers(updatedPlayers);
      playersRef.current = updatedPlayers;

      // Vérifier si le score du joueur a changé
      const currentPlayer = Object.values(updatedPlayers).find(player => player.pseudo === pseudo);
      const currentScore = currentPlayer?.score || 0;

      // Le serveur retire la pénalité à son terme ou sur "Reset Buzzer"
      if (!currentPlayer?.penalty) setPenalty(null);
      
      if (prevScore.current !== currentScore) {
        setScoreIncreased(currentScore > prevScore.current);
        setScoreChanged(true);
        prevScore.current = currentScore;
      }
  
      const playerExists = Object.values(updatedPlayers).some(
        (player) => player.pseudo === pseudo && !player.disconnected
      );
  
      if (!playerExists && joined) {
        socket.emit('check_if_kicked', { roomCode, pseudo }, (response) => {
          if (response && response.kicked) {
            onError('Vous avez été expulsé de la salle par l\'administrateur.');
            navigateToHome();
          } else {
            connectToRoomAndUpdateState();
          }
        });
      }
    };
  
    const onRoomClosed = (data: { players?: Players }) => {
      roomClosedRef.current = true;
      
      let playersData = (data && data.players) ? data.players : playersRef.current;
      
      if (Object.keys(playersData).length > 0) {
        const rankedPlayers = Object.values(playersData)
          .filter(player => !player.isAdmin)
          .sort((a, b) => b.score - a.score);
        
        setFinalPlayers(rankedPlayers);
        setRoomClosed(true);
        endModalRef.current = true;
        
        setTimeout(() => {
          // Les notifications recouvriraient les boutons et le bas du classement
          toast.dismiss();
          setShowFinalRanking(true);
        }, 50);
      } else {
        connectToRoomAndUpdateState();
      }
    };
  
    const onDisconnect = () => {
      setIsDisabled(true);
      setIsBuzzing(false);
      onWarning('Connexion au serveur perdue. Tentative de reconnexion...');
    };
  
    const onKicked = () => {
      localStorage.setItem('kicked_from_' + roomCode, 'true');
      
      localStorage.removeItem('roomCode');
      localStorage.removeItem('pseudo');
      setRoomCode('');
      setPseudo('');
      setJoined(false);
      setPlayers({});
  
      onError('Vous avez été expulsé de la salle par l\'administrateur.');
      
      navigateToHome();
    };

    const handleJudgeAnswer = (data) => {
      //console.log('[ClientView] Événement judge_answer REÇU:', JSON.stringify(data));
      const { trackInfo, artistFound: serverArtistFound, titleFound: serverTitleFound } = data;
      const currentRoomType = roomOptions?.roomType || 'Standard';
    
      // FORCER la réinitialisation du buzzer quel que soit le cas
      setBuzzedBy('');
      setShowBuzzedDialog(false);
    
      // CORRECTION : Gérer trackInfo seulement si Spotify est activé pour la salle
      if (roomMusicProviderId(roomOptions)) {
        // Mettre à jour l'info piste si fournie ET si Spotify est activé
        if (trackInfo) {
          setMusicTrackInfo(trackInfo);
          //console.log('[ClientView] judge_answer - setMusicTrackInfo AVEC:', trackInfo);
        } else {
          console.warn('[ClientView] judge_answer - trackInfo MANQUANT pour une salle Spotify !');
        }
      } else {
        // Pour les salles sans Spotify, on s'assure que musicTrackInfo reste null
        setMusicTrackInfo(null);
        //console.log('[ClientView] judge_answer - Salle sans Spotify, trackInfo ignoré');
      }
    
      // Mettre à jour l'état trouvé EXACTEMENT comme reçu du serveur
      setFoundArtist(serverArtistFound);
      setFoundTitle(serverTitleFound);
      if (data.undone) return;
       
      // Calculer si piste/question trouvée selon le serveur
      const trackFullyFoundServer = 
        (currentRoomType === 'Standard' && (serverArtistFound || serverTitleFound)) ||
        (currentRoomType === 'Titre/Artiste' && serverArtistFound && serverTitleFound);
      
      // Désactiver le buzzer si piste/question trouvée ou réactiver si nécessaire
      if (trackFullyFoundServer) {
        //console.log("Piste/question entièrement trouvée (selon serveur), désactivation du buzzer.");
        setIsDisabled(true);
      } else if (!gamePaused) {
        // Introduire un délai avant de réactiver le buzzer
        // ✅ IMPORTANT : Ne désactiver QUE si pas déjà désactivé (pour ne pas écraser une pénalité en cours)
        const wasAlreadyDisabled = isDisabled;
        if (!wasAlreadyDisabled) {
          setIsDisabled(true); // Garder désactivé pendant le délai
        }
        //console.log("Jugement reçu, application d'un délai avant réactivation du buzzer.");
        setTimeout(() => {
          // ✅ Ne réactiver QUE si on n'était pas déjà désactivé (= pas de pénalité)
          if (wasAlreadyDisabled) {
            //console.log("Buzzer reste désactivé (pénalité en cours pour ce joueur).");
            return;
          }
          
          // Re-vérifier les conditions au moment de la réactivation
          const currentTrackFullyFoundAfterDelay = 
            (roomOptions?.roomType === 'Standard' && (foundArtist || foundTitle)) ||
            (roomOptions?.roomType === 'Titre/Artiste' && foundArtist && foundTitle);
    
          if (!currentTrackFullyFoundAfterDelay && !gamePaused) {
            setIsDisabled(false);
            //console.log("Buzzer réactivé après délai post-jugement.");
            onInfo('Le buzzer est à nouveau disponible.');
          } else {
            //console.log("Buzzer reste désactivé après délai post-jugement (piste/question trouvée ou jeu en pause).");
          }
        }, 1000); // Délai de 1 seconde
      }
    };
    
    const handleMusicTrackChanged = (data) => {
      if (!roomMusicProviderId(roomOptions)) {
        console.warn('[ClientView] spotify_track_changed reçu mais Spotify non activé pour cette salle');
        return;
      }
      const newTrack = data.newTrack || null; // Récupérer les infos de la nouvelle piste
    
      // Mettre à jour l'état Spotify : nouvelle piste et reset du statut trouvé
      setMusicTrackInfo(newTrack);
      setFoundArtist(false);
      setFoundTitle(false);

      // Reset le buzzer avec un délai de 3 secondes
      resetLocalBuzzerState(false, 3000);

      onInfo("Nouvelle piste ! Buzzer disponible dans 3 secondes...");
    };

    const handleRoomOptionsUpdated = (options) => {
      //console.log("[ClientView] Événement room_options_updated REÇU:", JSON.stringify(options));
      setRoomOptions(options || { roomType: 'Standard', spotifyEnabled: false });
      // Potentiellement recalculer l'état du buzzer si le roomType change
      const trackFullyFound =
        (options?.roomType === 'Standard' && (foundArtist || foundTitle)) ||
        (options?.roomType === 'Titre/Artiste' && foundArtist && foundTitle);
      if (!gamePaused && !buzzedBy && !trackFullyFound) {
        setIsDisabled(false);
      } else {
        setIsDisabled(true);
      }
    };
    
    // Enregistrer tous les écouteurs d'événements
    on('room_paused', () => {
      // Mettre à jour l'état de pause sans condition
      setGamePaused(true);
      setIsDisabled(true);
      
      // N'afficher la notification que si ce n'est pas consécutif à une déconnexion admin
      const now = Date.now();
      if (now - Number(lastAdminDisconnectRef.current) > 500) {
        // Pas de notification si déconnexion admin récente
        onInfo('L\'administrateur a mis la partie en pause');
      }

    });
    
    on('room_resumed', () => {
      setGamePaused(false);
      // ✅ CORRECTION : Ne pas réactiver le buzzer si un délai de changement de piste est en cours
      if (!buzzedBy && !buzzerDelayActiveRef.current) {
        setIsDisabled(false);
      }
      // Si un délai est en cours, le buzzer restera désactivé jusqu'à la fin du timeout
      onInfo('La partie a repris');
    });
    
   
    // Simplifier en supprimant les notifications en doublon
    on('admin_disconnected', () => {
        // Enregistrer le timestamp AVANT de mettre à jour l'interface
        lastAdminDisconnectRef.current = Date.now();
        // Mettre à jour l'état d'interface
        setAdminPresent(false);
        setShowAdminMissingDialog(true);
          
        // Mettre en pause sans afficher une notification supplémentaire
        setGamePaused(true);
        setIsDisabled(true);
      
        // Une seule notification
        onWarning('L\'administrateur s\'est déconnecté. Partie en pause.');
    });
    
    on('admin_connected', () => {
      // Vérifier si l'état d'interface indique que l'admin était absent
      if (!adminPresent) {
        setAdminPresent(true);
        setShowAdminMissingDialog(false);
        
        // Une seule notification, uniquement si l'admin était réellement absent auparavant
        onSuccess('L\'administrateur est de retour');
      } 
    });
    
    // Remplacer le gestionnaire game_paused pour éviter les doublons
    on('game_paused', ({ paused }) => {
      // Toujours mettre à jour l'état
      setGamePaused(paused);
      
      if (paused) {
        setIsDisabled(true);
        
        // N'afficher la notification que si ce n'est pas lié à une déconnexion admin
        const now = Date.now();
        if (now - Number(lastAdminDisconnectRef.current) > 500) {
          onInfo('L\'administrateur a mis la partie en pause');
        }
      } else {
        // ✅ CORRECTION : Ne pas réactiver le buzzer si un délai de changement de piste est en cours
        if (!buzzedBy && !buzzerDelayActiveRef.current) {
          setIsDisabled(false);
        }
        // Si un délai est en cours, le buzzer restera désactivé jusqu'à la fin du timeout
        onInfo('La partie a repris');
      }
    });
    on('buzzed', onBuzzed);
    on('buzz_cleared', onBuzzCleared);
    on('reset_buzzer', onBuzzerReset);
    on('update_players', onUpdatePlayers);
    on('room_closed', onRoomClosed);
    on('disconnect', onDisconnect);
    on('kicked', onKicked);
    // Un autre téléphone demande ce pseudo : répondre garde la place
    const onSeatCheck = (data: { roomCode: string }, answer: (present: boolean) => void) => answer(data.roomCode === roomCode);
    on('seat_check', onSeatCheck);
    on('seat_taken', () => setRoomError('Votre place a été reprise sur un autre téléphone.'));
    on('buzzer_disabled', onBuzzerDisabled);
    on('penalty_state', onPenaltyState);
    on('buzzer_enabled', onBuzzerEnabled);
    on('judge_answer', handleJudgeAnswer);
    const stopTrackChanges = subscribeToTrackChanges(socket, handleMusicTrackChanged);
    on('room_options_updated', handleRoomOptionsUpdated);

    // NOUVEAU : Réinitialisation pour question suivante
    on('next_question', () => {
      //console.log("[ClientView] Question suivante - réinitialisation");
      setFoundArtist(false);
      setFoundTitle(false);
      setBuzzedBy('');
      setFirstBuzzer(null);
      setIsDisabled(false); // Réactiver le buzzer
      if (roomMusicProviderId(roomOptions)) {
        setMusicTrackInfo(null);
      }
    });
  
    // Nettoyage à la destruction du composant
    return () => {
      off('room_paused');
      off('room_resumed');
      off('admin_disconnected');
      off('admin_connected');
      off('buzzed');
      off('buzz_cleared');
      off('reset_buzzer');
      off('update_players');
      off('room_closed');
      off('disconnect', onDisconnect);
      off('kicked');
      off('seat_check', onSeatCheck);
      off('seat_taken');
      off('game_paused');
      off('buzzer_disabled');
      off('penalty_state');
      off('buzzer_enabled');
      off('judge_answer');
      stopTrackChanges();
      off('room_options_updated');
      off('next_question');
    };
  }, [socket, roomCode, pseudo, setActiveRoomCode, navigate, joined, gamePaused, buzzedBy, roomOptions, firstBuzzer, foundArtist, foundTitle]);

  useEffect(() => {
    if (!roomCode || !pseudo) return;

    const join = () => connectToRoomAndUpdateState();
    socket.on('connect', join);
    if (socket.connected) join();
    return () => {
      joiningRoomRef.current = null;
      socket.off('connect', join);
    };
  }, [socket, roomCode, pseudo]);

  // Gestion du buzzer pendant les déconnexions
  useEffect(() => {
    if (!isConnected && joined) {
      setIsDisabled(true);
    }
    
    // ✅ Ne pas réactiver le buzzer si un délai est en cours (changement de piste)
    if (isConnected && joined && !joiningRoomRef.current && !buzzerDelayActiveRef.current) {
      const currentPlayer = Object.values(players).find(player => player.pseudo === pseudo);
      if (currentPlayer && !currentPlayer.buzzed) {
        setIsDisabled(false);
      }
    }
  }, [isConnected, joined, players, pseudo]);

  // ✅ CORRECTION : Désactiver le buzzer quand la piste est pleinement trouvée
  // MAIS SEULEMENT si on n'est pas déjà dans un état de pénalité/délai
  useEffect(() => {
    if (!joined || !roomMusicProviderId(roomOptions)) return;

    const trackFullyFound = 
      (roomOptions?.roomType === 'Standard' && (foundArtist || foundTitle)) ||
      (roomOptions?.roomType === 'Titre/Artiste' && foundArtist && foundTitle);

    if (trackFullyFound) {
      // Désactiver le buzzer SEULEMENT si on est actuellement actif
      // NE PAS interférer avec les pénalités en cours
      if (!isDisabled) {
        setIsDisabled(true);
      }
    }
    // NE PAS réactiver automatiquement ici - laisser les autres mécanismes le faire
  }, [foundArtist, foundTitle, roomOptions, joined, isDisabled]);

  // Le plein écran est réservé à la salle : il s'arrête en quittant la page ou sur une erreur.
  useEffect(() => exitFullscreen, []);

  useEffect(() => {
    if (roomError) exitFullscreen();
  }, [roomError]);

  // Après un rechargement, aucun bouton « Rejoindre » n'a été touché : le premier appui le remplace.
  // Une seule fois, pour ne pas contrarier un joueur qui quitte ensuite le plein écran.
  useEffect(() => {
    if (!joined || roomError) return;
    window.addEventListener('pointerup', enterFullscreen, { once: true });
    return () => window.removeEventListener('pointerup', enterFullscreen);
  }, [joined, roomError]);

  // Effet simple pour le Wake Lock - empêche l'écran de s'éteindre
  useEffect(() => {
    let wakeLock = null;
    let wakeLockInterval = null;
    let pending = false;
    let disposed = false;
    
    const requestWakeLock = async (gesture?: Event) => {
      if (pending || (wakeLock && !wakeLock.released)) return;
      pending = true;
      try {
        const lock = await navigator.wakeLock.request('screen');
        if (disposed) {
          lock.release();
          return;
        }
        wakeLock = lock;
        stopNoSleepFallback();
        toast.dismiss('wake-lock');
        console.log('Wake Lock activé via API standard');
        
        // Gérer la libération automatique (onglet caché, etc.)
        lock.addEventListener('release', () => {
          console.log('Wake Lock libéré automatiquement');
        });
      } catch (err) {
        console.log('Wake Lock API échoué:', err.message);
        if (disposed) return;
        enableNoSleepFallback();
        // Refusé malgré un appui : la cause est ailleurs, inutile de le redemander au joueur
        if (gesture) toast.dismiss('wake-lock');
        else info('Touchez l\'écran pour qu\'il reste allumé', { toastId: 'wake-lock', autoClose: false });
      } finally {
        pending = false;
      }
    };
    
    const stopNoSleepFallback = () => {
      if (!wakeLockInterval) return;
      clearInterval(wakeLockInterval);
      wakeLockInterval = null;
      document.getElementById('wake-lock-video')?.remove();
      console.log('Wake Lock fallback désactivé');
    };
    
    const enableNoSleepFallback = () => {
      if (wakeLockInterval) return;
      // Créer une vidéo très courte et silencieuse - Version optimisée iOS 16+
      const video = document.createElement('video');
      video.style.cssText = 'position:fixed;top:-1px;left:-1px;width:1px;height:1px;opacity:0;pointer-events:none;';
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      
      // Attributs optimisés pour iOS récent
      video.setAttribute('webkit-playsinline', 'true');
      video.setAttribute('preload', 'metadata');
      video.setAttribute('autoplay', 'true');
      video.setAttribute('playsinline', '');
      video.setAttribute('controls', String(false));
      
      // WebM optimisé + ID pour éviter les doublons
      video.id = 'wake-lock-video';
      video.src = 'data:video/webm;base64,GkXfo0AgQoaBAUL3gQFC8oEEQvOBCEKCQAR3ZWJtQoeBAkKFgQIYU4BnQI0VSalmQCgq17FAAw9CQE2AQAZ3aGFtbXlXQ4BnQI4fVIEMAARCR0CDrAFCiAFCuAFCtwFCigFCjQFCnQFCmgFCnAFCfwFCrQFCuwFCvAFCpQFCiAFCnQFCvQFCuwFCfAFCsQFCwgFCsAFCrQFCugFCvwFCsAFCrAFCsAFCpQFCigFCpQFCbAFCtwFCsQFCsAFCvQFCvwFCuwFCsAFCrgFCrgFCsAFCqgFCsQFCqgFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCsAFCs=';
      
      document.body.appendChild(video);
    
      const keepAwake = () => {
        // Méthode 1: Redémarrer la vidéo (technique principale)
        video.currentTime = 0;
        video.play().catch(() => {
          //console.log('Fallback vidéo: tentative de rechargement');
        });
        
        // Méthode 2: Backup renforcé pour iOS 16+
        if (Math.random() < 0.25) { // Augmenter à 25% pour iOS récent
          // Technique A: CSS custom property avec timestamp
          const timestamp = Date.now();
          document.body.style.setProperty('--wake-lock-timestamp', timestamp.toString());
          
          // Technique B: Micro-animation CSS invisible renforcée
          const helper = document.createElement('div');
          helper.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;transform:translateZ(0);opacity:0.01;';
          document.body.appendChild(helper);
          
          // Force un reflow multiple pour iOS récent
          helper.offsetHeight;
          helper.offsetWidth;
          
          // Technique C: Manipulation CSS supplémentaire
          helper.style.transform = 'translateZ(0.01px)';
          helper.offsetHeight; // Second reflow
          
          setTimeout(() => {
            if (helper.parentNode) {
              document.body.removeChild(helper);
            }
          }, 150); // Légèrement plus long
        }
      };
      
      // Intervalle optimisé pour iOS récent (1.2 secondes)
      wakeLockInterval = setInterval(keepAwake, 1200);
      console.log('Wake Lock fallback activé (WebM + backup renforcé pour iOS 16+)');
    };
   
    const handleVisibilityChange = () => {
      // Réactiver le wake lock quand on revient sur la page
      if (document.visibilityState === 'visible' && 'wakeLock' in navigator) requestWakeLock();
    };
    
    // Activer le wake lock quand l'utilisateur rejoint
    if (joined) {
      if ('wakeLock' in navigator) {
        requestWakeLock();
        // Safari le refuse sans appui préalable (rechargement de la page) : on redemande au toucher
        window.addEventListener('pointerup', requestWakeLock, true);
      } else {
        enableNoSleepFallback();
      }
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    
    // Nettoyage
    return () => {
      disposed = true;
      if (wakeLock && !wakeLock.released) {
        wakeLock.release()
          .then(() => console.log('Wake Lock libéré'))
          .catch(e => console.log('Erreur libération Wake Lock:', e));
      }
      
      stopNoSleepFallback();
      toast.dismiss('wake-lock');
      window.removeEventListener('pointerup', requestWakeLock, true);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [joined]);

  // useEffect pour détecter les changements de connexion réseau
  useEffect(() => {
    const handleOnline = () => {
    setIsOnline(true);
    console.log('🟢 Connexion réseau rétablie');
  };
  
  const handleOffline = () => {
    setIsOnline(false);
    console.log('🔴 Connexion réseau perdue');
  };
  
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  
  return () => {
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
  };
}, []);

  // Effet pour envoyer un ping périodique au serveur pour calcul de la latence buzzer
  useEffect(() => {
    if (!socket || !roomCode) return;
  
    // Fonction pour envoyer un ping
    const sendPing = () => {
      const timestamp = Date.now();
      socket.emit('ping', timestamp, (response) => {
        // Le ping est géré automatiquement côté serveur
        // Pas besoin de traitement particulier côté client
      });
    };
  
    // Ping initial
    sendPing();

    // Ping périodique toutes les 10 secondes
    const pingInterval = setInterval(sendPing, 10000);
  
    return () => {
      clearInterval(pingInterval);
    };
  }, [socket, roomCode]);

  // Effet pour bloquer/débloquer le scroll du body
  useEffect(() => {
    // Bloquer le scroll quand le composant est monté
    document.body.style.overflow = 'hidden';

    // Fonction de nettoyage pour réactiver le scroll quand le composant est démonté
    return () => {
      document.body.style.overflow = 'auto'; // Ou 'visible' ou '' selon le défaut souhaité
    };
  }, []); // Le tableau vide assure que l'effet s'exécute seulement au montage/démontage

  // Calculer le rang du joueur actuel (à placer avant le return)
  const sortedPlayers = useMemo(() => {
    return Object.values(players)
      .filter(player => !player.isAdmin)
      .sort((a, b) => b.score - a.score);
  }, [players]);

  const myRankIndex = sortedPlayers.findIndex(p => p.pseudo === pseudo);
  const myRank = myRankIndex !== -1 ? myRankIndex + 1 : null;
  const totalPlayers = sortedPlayers.length;

  // Rendu conditionnel si pas de code de salle ou pas de pseudo
  if (!roomCode || !pseudo) {
    return (
      <div className={viewClass}>
        <div className={centeredScreenClass}>
          <Card className="tw:max-w-[400px] tw:p-8">
            <ExclamationTriangleIcon className="tw:mb-4 tw:inline-block tw:size-9 tw:align-middle tw:text-danger" />
            <h2 className={screenTitleClass}>Paramètres manquants</h2>
            <p className="tw:mt-0 tw:mb-6 tw:leading-normal">Veuillez rejoindre une salle via la page d'accueil.</p>
            <Button onClick={() => navigate('/')}>
              Retour à l'accueil
            </Button>
          </Card>
        </div>
      </div>
    );
  }

  // Rendu conditionnel en cas d'erreur de salle
  if (roomError) {
    return (
      <div className={viewClass}>
        <Modal
          open={!!roomError}
          onClose={() => setRoomError('')}
          className={messageModalClass}
          focusDialog
          title={
            <span className="tw:flex tw:items-center tw:gap-3">
              <ExclamationTriangleIcon className={cn(dialogIconClass, 'tw:text-danger')} />
              Erreur de connexion
            </span>
          }
          description={roomError}
          footer={
            <Dialog.Close asChild>
              <Button onClick={navigateToHome}>
                Retour à l'accueil
              </Button>
            </Dialog.Close>
          }
        />
      </div>
    );
  }

  // Rendu conditionnel si salle fermée et classement final à afficher
  if (roomClosed && showFinalRanking) {
    const myIndex = finalPlayers.findIndex((player) => player.pseudo === pseudo);
    return (
      <div className={viewClass}>
        {/* Tout tient dans la fenêtre : seule la suite du classement défile */}
        <Modal
          open={showFinalRanking}
          onClose={handleCloseFinalRanking}
          className={cn(noCloseButton, 'tw:compact:max-h-[96dvh]')}
          focusDialog
          bodyClassName="tw:flex tw:flex-col tw:gap-3 tw:max-[577px]:px-3 tw:compact:gap-2 tw:compact:py-2"
          title={
            <span className="tw:flex tw:items-center tw:gap-3">
              <span className="tw:text-2xl">🎉</span>
              <span>Merci d'avoir participé !</span>
            </span>
          }
          footer={
            <div className="tw:flex tw:w-full tw:flex-col tw:gap-2 tw:min-[481px]:flex-row tw:min-[481px]:justify-between">
              <a
                href={brand.instagram.url}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClass('outline', 'md', 'tw:px-2!')}
              >
                <img
                  src="https://cdn.jsdelivr.net/gh/walkxcode/dashboard-icons/png/instagram.png"
                  alt=""
                  className="tw:size-5"
                />
                Suivez-nous sur Instagram
              </a>
              <Dialog.Close asChild>
                <Button onClick={handleCloseFinalRanking}>
                  Retourner à l'accueil
                </Button>
              </Dialog.Close>
            </div>
          }
        >
          <p className="tw:m-0 tw:shrink-0 tw:text-center tw:text-[0.9rem] tw:leading-snug tw:text-ink-soft tw:dark:text-ink-soft-dark">
            Salle fermée, voici le classement final ! 🏆
          </p>
          <Podium ranking={finalPlayers} myIndex={myIndex} />
          {myIndex >= 0 && (
            <p className="tw:m-0 tw:shrink-0 tw:rounded-lg tw:bg-[rgb(var(--brand-rgb)/0.1)] tw:px-3 tw:py-1.5 tw:text-center tw:text-[0.9rem] tw:font-semibold">
              Toi : {standing(finalPlayers, myIndex)}
            </p>
          )}
          {finalPlayers.length > 3 && (
            // Sans barre de défilement sur mobile, le fondu signale qu'il reste des joueurs
            <div className="tw:min-h-24 tw:overflow-y-auto tw:pb-8 tw:[mask-image:linear-gradient(#000_calc(100%_-_2.5rem),transparent)]">
              <table className="tw:m-0 tw:w-full tw:table-fixed tw:border-collapse">
                <thead>
                  <tr>
                    <th className={cn(finalHeadClass, 'tw:w-16 tw:text-center')}>Rang</th>
                    <th className={finalHeadClass}>Pseudo</th>
                    <th className={cn(finalHeadClass, 'tw:w-20')}>Score</th>
                  </tr>
                </thead>
                <tbody>
                  {finalPlayers.slice(3).map((player, index) => (
                    <tr key={index} className={cn(index + 3 === myIndex && 'tw:bg-[rgb(var(--brand-rgb)/0.1)] tw:font-semibold')}>
                      <td className={cn(finalCellClass, 'tw:text-center tw:text-ink-soft tw:dark:text-ink-soft-dark')}>{index + 4}</td>
                      <td className={finalCellClass}>{player.pseudo}</td>
                      <td className={cn(finalCellClass, 'tw:font-semibold tw:text-brand tw:dark:text-brand-neon')}>{player.score}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Modal>
      </div>
    );
  } 
  
  // Rendu conditionnel si en attente de connexion
  if (!joined) {
    return (
      <div className={viewClass}>
        <div className={centeredScreenClass}>
          <div className="tw:mb-8">
            <div className="tw:box-border tw:size-[50px] tw:animate-spin tw:rounded-full tw:border-4 tw:border-solid tw:border-[rgba(0,0,0,0.1)] tw:border-l-brand tw:dark:border-[rgba(255,255,255,0.1)] tw:dark:border-l-brand"></div>
          </div>
          <h2 className={screenTitleClass}>Connexion en cours</h2>
          <Card className="tw:my-6 tw:p-4">
            <p className="tw:mt-0 tw:mb-3 tw:leading-normal"><span className="tw:mr-2 tw:font-semibold">Salle :</span> {roomCode}</p>
            <p className="tw:m-0 tw:leading-normal"><span className="tw:mr-2 tw:font-semibold">Pseudo :</span> {pseudo}</p>
          </Card>
          {!isConnected && (
            <div className={cn(connectingStatusClass, 'tw:bg-[rgba(255,193,7,0.1)] tw:text-warning tw:dark:bg-[rgba(255,193,7,0.15)]')}>
              <UpdateIcon className="tw:size-5 tw:align-middle" />
              <span>Reconnexion en cours...</span>
            </div>
          )}
          {socketError && (
            <div className={cn(connectingStatusClass, 'tw:bg-[rgba(220,53,69,0.1)] tw:text-danger tw:dark:bg-[rgba(220,53,69,0.15)]')}>
              <ExclamationTriangleIcon className="tw:size-5 tw:align-middle" />
              <span>{socketError}</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  const currentScore = Object.values(players).find(player => player.pseudo === pseudo)?.score || 0;
  const isLinked = isConnected && isOnline;
  const countdownShown = trackChangeCountdown !== null && !gamePaused && !isBuzzing;
  // L'ordre ne sert qu'à la couleur : la pause et le décompte priment sur « bloqué »
  const buzzerState = gamePaused ? 'paused' : isBuzzing ? 'buzzing' : trackChangeCountdown !== null ? 'countdown' : buzzerDisabled ? 'disabled' : 'active';
  const selfBuzzed = buzzedBy === pseudo;
  const hasButtonStatus = gamePaused || isBuzzing || (buzzerDisabled && trackChangeCountdown === null);
  const centerWhoOnMobile = roomOptions?.whoGame && !isRankingExpanded;
  const whoMobileSpacer = centerWhoOnMobile && 'tw:max-[769px]:flex-[1_0_4px]';

  // Rendu principal - Vue client
  return (
    <div className={viewClass}>
      {/* Alerte de dérive temporelle */}
      <TimeSyncWarning />
      
      {/* La page ne défile pas : ce qui ne tient pas reste atteignable ici. Le bas laisse la place au classement. */}
      <div ref={clientBody} className={cn('tw:box-border tw:flex tw:h-full tw:max-h-full tw:w-full tw:max-w-[800px] tw:flex-col tw:overflow-x-hidden tw:overflow-y-auto tw:px-4 tw:pt-4 tw:pb-[60px] tw:max-[769px]:px-3 tw:max-[769px]:pt-3 tw:max-[351px]:px-2 tw:max-[351px]:pt-2', centerWhoOnMobile && 'tw:max-[769px]:pb-[calc(var(--ranking-height)_-_0.5rem)]')}>
        <div className="tw:flex tw:w-full tw:items-center tw:justify-between tw:pt-4 tw:pb-2 tw:max-[769px]:pt-2 tw:max-[769px]:pb-1 tw:max-[481px]:pt-1 tw:compact:py-0">
          <div className={cn('tw:flex tw:w-full tw:flex-col tw:gap-3 tw:max-[481px]:gap-2 tw:compact:gap-[0.35rem]', whoPhase === 'guessing' && 'tw:phone-short:relative')}>
            <div className={cn('tw:flex tw:items-center tw:justify-between tw:max-[481px]:gap-2', whoPhase === 'guessing' && 'tw:phone-short:absolute tw:phone-short:inset-y-0 tw:phone-short:right-0 tw:phone-short:z-10')}>
              <h2 className={cn('tw:m-0 tw:rounded-lg tw:bg-[linear-gradient(135deg,var(--brand),var(--brand-neon))] tw:px-6 tw:py-3 tw:text-[1.5rem] tw:leading-[1.2] tw:font-semibold tw:tracking-[1px] tw:text-white tw:shadow-[0_2px_4px_rgba(0,0,0,0.05)] tw:max-[481px]:grow tw:max-[481px]:px-4 tw:max-[481px]:py-2 tw:max-[481px]:text-center tw:max-[481px]:text-[1.2rem] tw:max-[351px]:px-[0.8rem] tw:max-[351px]:py-[0.4rem] tw:max-[351px]:text-[1rem] tw:compact:px-4 tw:compact:py-[0.4rem] tw:compact:text-[1.2rem]', whoPhase === 'guessing' && 'tw:phone-short:sr-only')}>Salle: {roomCode}</h2>
              <Tooltip.Provider>
                <Tooltip.Root>
                  <Tooltip.Trigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className={cn('tw:mr-2 tw:rounded-full!', whoPhase === 'guessing' && 'tw:phone-short:mr-0.5 tw:phone-short:size-9')}
                      onClick={navigateToHome}
                      aria-label="Quitter la salle"
                    >
                      <ExitIcon className="tw:inline-block tw:align-middle" />
                    </Button>
                  </Tooltip.Trigger>
                  <Tooltip.Portal>
                    <Tooltip.Content className={tooltipClass} side="bottom">
                      Quitter la salle
                      <Tooltip.Arrow className="tw:fill-[#333]" />
                    </Tooltip.Content>
                  </Tooltip.Portal>
                </Tooltip.Root>
              </Tooltip.Provider>
            </div>
            <div className={cn('tw:flex tw:items-center tw:justify-between tw:gap-4 tw:overflow-hidden tw:rounded-lg tw:bg-[rgba(248,249,250,0.7)] tw:px-4 tw:py-3 tw:shadow-[0_2px_4px_rgba(0,0,0,0.05)] tw:backdrop-blur-[10px] tw:max-[481px]:gap-2 tw:max-[481px]:px-3 tw:max-[481px]:py-2 tw:compact:px-3 tw:compact:py-[0.4rem] tw:dark:bg-[#1b2740] tw:dark:shadow-[0_0_0_1px_rgb(255_255_255/0.12)] tw:dark:backdrop-blur-none', whoPhase === 'guessing' && 'tw:phone-short:pr-10')}>
              <div className="tw:min-w-0 tw:flex-auto tw:overflow-hidden tw:text-left tw:text-[1rem] tw:font-medium tw:text-ellipsis tw:whitespace-nowrap tw:max-[481px]:max-w-[65%] tw:max-[481px]:text-[0.95rem] tw:max-[351px]:max-w-[60%] tw:max-[351px]:text-[0.9rem]">
                <span className={whoPhase === 'guessing' ? 'tw:phone-short:hidden' : undefined}>Pseudo: </span>
                {whoPhase === 'guessing' && <span className="tw:hidden tw:phone-short:inline">{roomCode} · </span>}
                {pseudo}
              </div>
              <div className={cn(
                'tw:ml-auto tw:shrink-0 tw:text-right tw:text-[1.3rem] tw:font-semibold tw:whitespace-nowrap tw:text-brand tw:dark:text-brand-neon tw:max-[769px]:text-[1rem] tw:max-[481px]:max-w-[65%] tw:max-[481px]:overflow-hidden tw:max-[481px]:text-[0.9rem] tw:max-[481px]:text-ellipsis tw:max-[351px]:max-w-[60%] tw:max-[351px]:text-[0.85rem]',
                scoreChanged && (scoreIncreased ? 'tw:animate-[client-score-up_0.8s_ease-in-out]' : 'tw:animate-[client-score-down_0.8s_ease-in-out]'),
              )}>
                Score: {currentScore}
              </div>
              <div className={cn(
                'tw:shrink-0 tw:rounded tw:px-2 tw:py-1 tw:text-[0.85rem] tw:font-medium tw:whitespace-nowrap',
                isLinked
                  ? 'tw:bg-[rgba(40,167,69,0.15)] tw:text-success tw:dark:bg-[rgba(40,167,69,0.2)] tw:dark:text-[#5bd778]'
                  : 'tw:bg-[rgba(255,193,7,0.15)] tw:text-[#e0a800] tw:dark:bg-[rgba(255,193,7,0.2)] tw:dark:text-[#ffda6a]',
              )}>
                <span className={cn('tw:mx-0.5 tw:inline-block tw:size-2 tw:rounded-full', isLinked ? 'tw:bg-success' : 'tw:bg-danger')}></span>
                <span className={isLinked ? 'tw:text-success' : 'tw:text-danger'}>
                  {isLinked ? 'Connecté' : 'Déconnecté'}
                </span>
              </div>
              {/* Indicateur de synchronisation temporelle */}
              <Tooltip.Provider>
                <Tooltip.Root>
                  <Tooltip.Portal>
                    <Tooltip.Content className={tooltipClass} side="bottom">
                      {isSynced ? (
                        <>
                          <div>Horloge synchronisée</div>
                          <div className="tw:text-[0.85em] tw:opacity-80">
                            Offset: {(timeOffset / 1000).toFixed(3)}s
                            {syncQuality && ` | Latence: ${Math.round(syncQuality.rtt)}ms`}
                          </div>
                        </>
                      ) : (
                        'Synchronisation en cours...'
                      )}
                      <Tooltip.Arrow className="tw:fill-[#333]" />
                    </Tooltip.Content>
                  </Tooltip.Portal>
                </Tooltip.Root>
              </Tooltip.Provider>
            </div>
          </div>
        </div>

        {/* Le buzzer est centré : ce bloc fait le pendant de la piste et de la place des notifications.
            Il cède en premier quand la hauteur manque, et s'efface classement déplié. */}
        <div
          aria-hidden="true"
          className={cn(whoPhase === 'guessing' ? 'tw:basis-3 tw:shrink-0 tw:compact:basis-1.5' : cn(balanceClass, 'tw:min-h-0 tw:shrink-[1000]',
            isRankingExpanded && 'tw:basis-0',
            !isRankingExpanded && 'tw:grow',
            !isRankingExpanded && (roomMusicProviderId(roomOptions) ? 'tw:basis-44' : 'tw:basis-20')), whoMobileSpacer)}
        />

        {roomOptions?.whoGame ? (
          <WhoPlayer
            round={whoRound}
            pseudo={pseudo}
            ask={(event, data) => new Promise(resolve => socket.timeout(8000).emit(event, { roomCode, ...data }, (lost, answer) => resolve(lost ? { error: 'Connexion trop lente, réessaie.' } : answer)))}
          />
        ) : yearShown ? (
          <YearPicker
            key={`${yearRound?.id}:${socket?.id}`}
            round={yearRound}
            pseudo={pseudo}
            onAnswer={(year, done) => {
              if (!socket?.connected || !yearRound) return done(false);
              socket.timeout(2_000).emit('year_answer', { roomCode, roundId: yearRound.id, year },
                (error: Error | null, reply?: { success?: boolean }) => done(!error && reply?.success === true));
            }}
          />
        ) : (
        <div className="tw:my-2 tw:flex tw:shrink-0 tw:items-center tw:justify-center tw:max-[351px]:my-[5px] tw:compact:my-1">
          <div className="tw:relative tw:flex tw:size-[calc(var(--buzzer)*1.12)] tw:items-center tw:justify-center">
            {/* Reste monté tant que la pénalité court, pour que l'anneau suive le temps réel */}
            {penalty?.isPenalty && penaltySecondsLeft > 0 && (
              <svg
                key={penalty.since}
                className={ringClass}
                style={{ visibility: buzzerDisabled && !gamePaused && trackChangeCountdown === null ? 'visible' : 'hidden' }}
                viewBox="0 0 220 220"
              >
                {/* En filigrane pour que l'état désactivé prédomine */}
                <circle className={cn(ringTrackClass, 'tw:stroke-[rgba(255,140,66,0.12)]')} cx="110" cy="110" r="105" />
                <circle
                  className={cn(ringProgressClass, 'tw:stroke-[rgba(255,140,66,0.5)]')}
                  style={{
                    animationDuration: `${penalty.duration}ms`,
                    animationDelay: `-${penalty.duration - penalty.remainingMs}ms`,
                    animationPlayState: penalty.frozen ? 'paused' : 'running'
                  }}
                  cx="110"
                  cy="110"
                  r="105"
                />
              </svg>
            )}
            {countdownShown && (
              <svg className={ringClass} viewBox="0 0 220 220">
                <circle
                  className={cn(ringTrackClass, 'tw:stroke-[rgba(127,127,127,0.25)]')}
                  cx="110"
                  cy="110"
                  r="105"
                />
                <circle
                  className={cn(ringProgressClass, 'tw:stroke-[#a24bd1] tw:dark:stroke-[#c084fc]')}
                  cx="110"
                  cy="110"
                  r="105"
                />
              </svg>
            )}
            {/* Même gabarit que les autres anneaux */}
            {gamePaused && (
              <svg className={ringClass} viewBox="0 0 220 220">
                <circle className={cn(ringTrackClass, 'tw:stroke-warning')} cx="110" cy="110" r="105" />
              </svg>
            )}
            <button
              className={cn(buzzerClass, buzzerStateClass[buzzerState])}
              onClick={handleBuzz}
              onTouchStart={handleBuzz}
              disabled={gamePaused || buzzerDisabled || isBuzzing}
            >
              <div className={cn('tw:flex tw:flex-col tw:items-center tw:justify-center tw:gap-3 tw:[text-shadow:0_2px_4px_rgba(0,0,0,0.2)]', hasButtonStatus && 'tw:mb-[calc(var(--buzzer)*0.1)] tw:compact:mb-7 tw:compact:gap-1')}>
                <LightningBoltIcon className={cn(
                  'tw:inline-block tw:size-[calc(var(--buzzer)*0.26)] tw:align-middle tw:[filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.3))] tw:max-[769px]:[filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.4))]',
                  (buzzerState === 'disabled' || buzzerState === 'paused') && 'tw:opacity-80',
                )} />
                <span className={buzzerState === 'countdown'
                  ? 'tw:text-[length:calc(var(--buzzer)*0.3)] tw:font-extrabold tw:tracking-[0.05em] tw:[text-shadow:0_0_20px_rgba(255,255,255,0.8),0_2px_8px_rgba(0,0,0,0.5),0_4px_12px_rgba(0,0,0,0.3)]'
                  : 'tw:text-[length:calc(var(--buzzer)*0.23)]'}
                >
                  {countdownShown ? trackChangeCountdown : 'BUZZ'}
                </span>
              </div>
              {gamePaused && (
                <div className={cn(buttonStatusClass, 'tw:bg-[rgba(0,0,0,0.2)]')}>
                  Partie en pause
                </div>
              )}
              {isBuzzing && !gamePaused && (
                <div className={cn(buttonStatusClass, 'tw:bg-[rgba(255,140,66,0.9)] tw:animate-[client-buzzing-text_1s_infinite_ease-in-out]')}>
                  Envoi en cours...
                </div>
              )}
              {(() => {
                // Calculer si la piste est trouvée pour afficher le bon message
                const trackFullyFound = 
                  (roomOptions?.roomType === 'Standard' && (foundArtist || foundTitle)) ||
                  (roomOptions?.roomType === 'Titre/Artiste' && foundArtist && foundTitle);
                
                if (buzzerDisabled && !gamePaused && !isBuzzing && trackChangeCountdown === null) {
                  const showPenalty = !trackFullyFound && penaltySecondsLeft > 0;
                  return (
                    <div className={cn(buttonStatusClass, 'tw:bg-[rgba(0,0,0,0.2)]')}>
                      {trackFullyFound ? 'Piste trouvée !' : waitingForCut ? 'Attends la coupure…' : 'Buzzer désactivé'}
                      {showPenalty && (
                        <span className="tw:block tw:text-[0.85em] tw:tabular-nums tw:opacity-80">
                          {penaltySecondsLeft} s{penalty?.frozen ? ' · en attente' : ''}
                        </span>
                      )}
                    </div>
                  );
                }
                return null;
              })()}
            </button>
          </div>
        </div>
        )}

        {/* Zone MusicTrackDisplay, sous le buzzer */}
        <div className={cn(balanceClass, 'tw:shrink-0', !isRankingExpanded && 'tw:grow', whoMobileSpacer)}>
          {lyricsShown ? (
            <div className="tw:mx-auto tw:my-4 tw:box-border tw:flex tw:w-[90%] tw:max-w-[650px] tw:items-center tw:gap-3 tw:rounded-xl tw:bg-white/80 tw:px-3 tw:py-2 tw:font-semibold tw:leading-[1.25] tw:compact:my-1 tw:dark:bg-[#1b2740] tw:dark:text-ink-dark">
              {lyricsRound?.phase === 'cut' && <RoundClock round={lyricsRound} className="tw:w-14" />}
              <div className="tw:min-w-0 tw:flex-1 tw:text-center">
                <LyricsGap round={lyricsRound!} />
                <p className="tw:m-0 tw:mt-1 tw:text-[0.8em] tw:font-normal tw:opacity-75">{musicTrackInfo?.artist} · {musicTrackInfo?.title}</p>
              </div>
            </div>
          ) : roomMusicProviderId(roomOptions) && !roomOptions?.whoGame && ( // Afficher seulement si Spotify est activé pour la salle
            <MusicTrackDisplay
              isVisible={true} // Ou basé sur une autre logique si nécessaire
              trackInfo={musicTrackInfo} // Passer l'objet trackInfo ou null
              roomType={roomOptions?.roomType || "Standard"}
              foundArtist={foundArtist}
              foundTitle={foundTitle}
              gameMode={gameMode}
            />
          )}
        </div>

        {/* Place des notifications au-dessus du classement ; cédée en premier quand la hauteur manque */}
        <div aria-hidden="true" className={cn('tw:min-h-0 tw:shrink tw:grow-0 tw:basis-20', centerWhoOnMobile && 'tw:max-[769px]:hidden')} />

        {/* Footer Zone - Modifié pour être déroulant */}
        {/* Déplié, le classement monte jusque sous le buzzer */}
        <div className={cn(
          'tw:fixed tw:inset-x-0 tw:bottom-0 tw:z-[100] tw:flex tw:flex-col tw:overflow-hidden tw:rounded-t-xl tw:border-0 tw:border-t-2 tw:border-solid tw:border-brand tw:bg-[rgba(248,249,250,0.9)] tw:shadow-[0_-6px_20px_rgb(var(--brand-rgb)/0.2)] tw:backdrop-blur-[8px] tw:[transition:max-height_0.3s_ease-in-out] tw:max-[769px]:rounded-t-lg tw:dark:border-brand-neon tw:dark:bg-[#232e46] tw:dark:shadow-[0_-6px_20px_rgb(var(--brand-neon-rgb)/0.18)]',
          isRankingExpanded
            ? 'tw:max-h-[max(180px,calc(100dvh-var(--buzzer)-205px))]'
            : 'tw:max-h-[var(--ranking-height)]',
        )}>
          {/* Header cliquable. `ranking-header` : crochet des notifications (styles/tw/client.css) */}
          <div
            className="ranking-header tw:box-border tw:flex tw:h-[60px] tw:shrink-0 tw:cursor-pointer tw:items-center tw:justify-between tw:border-0 tw:border-b tw:border-solid tw:border-[rgba(0,0,0,0.05)] tw:px-4 tw:py-3 tw:select-none tw:max-[769px]:h-[55px] tw:max-[769px]:gap-2 tw:max-[769px]:border-[rgba(233,236,239,0.8)] tw:max-[769px]:bg-[rgba(248,249,250,0.95)] tw:max-[769px]:backdrop-blur-[5px] tw:max-[481px]:h-[45px] tw:max-[481px]:px-2 tw:max-[481px]:py-[0.4rem] tw:max-[381px]:py-[0.6rem] tw:dark:border-[#333e59] tw:dark:bg-[#232e46]"
            onClick={() => setIsRankingExpanded(!isRankingExpanded)} // Ajout du onClick
          >
            <div className={headerGroupClass}>
              <h3 className="tw:m-0 tw:text-[1.25rem] tw:leading-[1.2] tw:font-semibold tw:max-[769px]:text-[1rem] tw:max-[769px]:whitespace-nowrap tw:dark:text-white!">Classement</h3>
              {myRank && (
                <span className="tw:ml-3 tw:rounded-lg tw:border tw:border-solid tw:border-brand tw:px-[0.6rem] tw:py-[0.2rem] tw:text-[0.85rem] tw:font-medium tw:whitespace-nowrap tw:text-brand tw:max-[769px]:ml-[0.4rem] tw:max-[769px]:px-[0.35rem] tw:max-[769px]:py-[0.1rem] tw:max-[481px]:ml-0 tw:max-[481px]:rounded tw:max-[481px]:py-[0.15rem] tw:max-[481px]:text-[0.75rem] tw:dark:border-brand-neon tw:dark:text-brand-neon">
                  Rang: {myRank} / {totalPlayers}
                </span>
              )}
            </div>
            <div className={headerGroupClass}>
              <div className={cn(
                pillClass,
                'tw:flex tw:cursor-help tw:items-center tw:rounded tw:px-2 tw:py-1 tw:text-[0.8rem] tw:[transition:all_0.3s_ease]',
                isSynced
                  ? 'tw:bg-[rgba(40,167,69,0.1)] tw:text-success tw:dark:bg-[rgba(40,167,69,0.15)]'
                  : 'tw:animate-[client-sync_2s_ease-in-out_infinite] tw:bg-[rgba(255,193,7,0.1)] tw:text-warning tw:dark:bg-[rgba(255,193,7,0.15)]',
              )}>
                <span className="tw:text-[0.75rem] tw:font-medium tw:tracking-[0.02em]">
                  {isSynced ? '⏱️OK' : '⏱️Sync...'}
                </span>
              </div>
              {/* Indicateur flèche */}
              <span className="tw:flex tw:items-center">
                {isRankingExpanded
                  ? <ChevronDownIcon className="tw:inline-block tw:align-middle" />
                  : <ChevronUpIcon className="tw:inline-block tw:align-middle" />}
              </span>
            </div>
          </div>

          {/* Conteneur du tableau (affiché si expanded) */}
          <div className="tw:min-h-0 tw:flex-1 tw:overflow-x-hidden tw:overflow-y-auto tw:rounded-xl tw:bg-[rgba(255,255,255,0.7)] tw:px-2 tw:shadow-[0_4px_24px_rgba(0,0,0,0.06)] tw:backdrop-blur-[10px] tw:dark:bg-[rgba(30,41,70,0.7)] tw:dark:shadow-[0_4px_24px_rgba(0,0,0,0.15)]">
            <table className="tw:m-0 tw:w-full tw:table-fixed tw:border-collapse">
              <thead>
                <tr>
                  <th className={cn(headCellClass, 'tw:w-14 tw:text-center')}>Rang</th>
                  <th className={cn(headCellClass, 'tw:text-left')}>Pseudo</th>
                  <th className={cn(headCellClass, 'tw:w-18 tw:text-right')}>Score</th>
                  <th className={cn(headCellClass, 'tw:w-18 tw:text-center')}>Statut</th>
                </tr>
              </thead>
              <tbody>
                {sortedPlayers.map((player, index) => ( // Utiliser sortedPlayers calculé plus haut
                  <tr
                    key={index}
                    className={cn(
                      player.pseudo === pseudo && 'tw:bg-[rgb(var(--brand-rgb)/0.05)] tw:dark:bg-brand-neon/10',
                      player.buzzed && 'tw:animate-[client-buzzed-row_1.5s_infinite] tw:dark:animate-[client-buzzed-row-dark_1.5s_infinite]',
                    )}
                  >
                    <td className={cn(cellClass, 'tw:text-center')}>
                      {index < 3 ? <span className={cn(rankClass, 'tw:w-[30px] tw:text-[1.15rem] tw:leading-none')}>{['🥇', '🥈', '🥉'][index]}</span> :
                       <span className={cn(rankClass, 'tw:w-[22px] tw:bg-[rgba(0,0,0,0.1)] tw:text-[0.95rem] tw:max-[481px]:text-[0.7rem] tw:max-[351px]:text-[0.65rem] tw:dark:bg-[rgba(255,255,255,0.1)] tw:dark:text-[#e0e0e0]')}>{index + 1}</span>}
                    </td>
                    <td className={cn(cellClass, 'tw:overflow-hidden tw:text-left tw:text-ellipsis tw:whitespace-nowrap')}>{player.pseudo}</td>
                    <td className={cn(cellClass, 'tw:text-right tw:font-semibold tw:text-brand tw:dark:text-brand-neon')}>{player.score}</td>
                    <td className={cn(cellClass, 'tw:text-center')}>
                      {player.disconnected ?
                        <span className={cn(playerStatusClass, 'tw:text-danger')}>
                          <ExclamationTriangleIcon className="tw:inline-block tw:align-middle" />
                        </span> :
                        <span className={cn(playerStatusClass, 'tw:text-success')}>
                          <CheckIcon className="tw:inline-block tw:align-middle" />
                        </span>
                      }
                    </td>
                  </tr>
                ))
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Dialog pour afficher qui a buzzé */}
      <Modal
        open={showBuzzedDialog && !!buzzedBy}
        onClose={() => setShowBuzzedDialog(false)}
        size="sm"
        className={cn(messageModalClass, 'tw:border-[3px] tw:border-solid tw:text-center tw:[&_h2]:flex-1', selfBuzzed ? 'tw:border-success' : 'tw:border-[#ff8c1a]')}
        title={
          <span className="tw:flex tw:items-center tw:justify-center tw:gap-3 tw:text-2xl">
            <BellIcon className={cn('tw:inline-block tw:size-14 tw:shrink-0 tw:align-middle tw:animate-[client-bell_2s_infinite_ease-in-out]', selfBuzzed ? 'tw:text-success!' : 'tw:text-[#ff8c1a]!')} />
            BUZZ!
          </span>
        }
        description={
          <span className={cn('tw:text-xl tw:font-medium', selfBuzzed ? 'tw:text-success' : 'tw:text-[#ff8c1a]')}>
            {selfBuzzed ? "C'est à vous !" : `${buzzedBy} a buzzé en premier !`}
          </span>
        }
      />

      {/* Dialog pour alerter que l'admin n'est pas présent */}
      <Modal
        open={showAdminMissingDialog}
        onClose={() => setShowAdminMissingDialog(false)}
        className={cn(messageModalClass, 'tw:border-0 tw:border-l-[5px] tw:border-solid tw:border-warning')}
        title={
          <span className="tw:flex tw:items-center tw:gap-3">
            <ExclamationTriangleIcon className={cn(dialogIconClass, 'tw:text-warning!')} />
            Administrateur déconnecté
          </span>
        }
        description="L'administrateur s'est déconnecté. La partie est en pause jusqu'à son retour."
      />
    </div>
  );
}

export default ClientView;
