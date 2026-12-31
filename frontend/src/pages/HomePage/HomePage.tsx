// src/components/HomePage.js
import React, { useState, useContext, useEffect, useEffectEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { currentMonth } from '../../utils/currentMonth';
import { AdminAuthContext } from '../../contexts/AdminAuthContext';
import { useNotification } from '../../contexts/NotificationContext';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import { Field, Input, inputClass } from '../../components/ui/Field';
import Modal from '../../components/ui/Modal';
import { storage } from '../../utils/storage';
import { whoFamilies } from '../../utils/whoFamilies';
import { brand, brandAssets } from '../../config/brand';
import { enterFullscreen } from '../../utils/fullscreen';

const cardPadding = 'tw:p-6 tw:phone-short:p-4 tw:md:p-10';
const titleClass = 'tw:mt-0 tw:mb-3 tw:text-2xl tw:font-medium tw:leading-tight tw:phone-short:mb-2 tw:phone-short:text-xl tw:md:text-3xl';
const fieldClass = 'tw:phone-short:mb-0';
const inputPadding = 'tw:py-3 tw:phone-short:py-2';
const joinButtonClass = 'tw:px-2! tw:phone-short:py-2.5!';
// Une carte repliée sur une seule ligne
const foldButtonClass = 'tw:cursor-pointer tw:self-center tw:border-0 tw:bg-transparent tw:px-4 tw:py-2 tw:text-sm tw:text-inherit tw:animate-slide-up tw:[animation-delay:0.4s] tw:phone-short:py-1 tw:hover:underline';
const linkClass = 'tw:text-black/80 tw:no-underline tw:hover:text-black tw:hover:underline tw:dark:text-white/80 tw:dark:hover:text-white';

// Lève une erreur si le serveur ne répond pas
const fetchRoomExists = async (roomCode: string): Promise<boolean> => {
  const response = await fetch(`${import.meta.env.VITE_BACKEND_URL}/api/rooms/${encodeURIComponent(roomCode)}/exists`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()).exists;
};

const checkRoomExists = async (roomCode, error, setRoomCodeFn = null) => {
  try {
    if (!await fetchRoomExists(roomCode)) {
      error('La salle n\'existe pas');
      storage.removeItem('roomCode');
      // Si une fonction setRoomCode est fournie, effacer l'input
      if (setRoomCodeFn) {
        setRoomCodeFn('');
      }
      return false;
    }
    
    return true;
  } catch (err) {
    error('Erreur de connexion au serveur');
    return false;
  }
};

const LYRICS_GAME = 'lyricsGame';
const YEAR_GAME = 'yearGame';
const WHO_GAME = 'whoGame';

function HomePage({ setActiveRoomCode }: { setActiveRoomCode: (code: string | null) => void }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [roomCode, setRoomCode] = useState('');
  const [pseudo, setPseudo] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [roomExists, setRoomExists] = useState(null); // null, true, false
  const [checkingRoom, setCheckingRoom] = useState(false);
  const [serverUnreachable, setServerUnreachable] = useState(false);
  const { isAdminAuthenticated, login, isOperator } = useContext(AdminAuthContext);
  const operator = isOperator();
  const { info, warning, error, success } = useNotification();
  const [showCreateRoomDialog, setShowCreateRoomDialog] = useState(false);
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const [showJoinForm, setShowJoinForm] = useState(false);
  const [scannedRoom, setScannedRoom] = useState(false);
  const [monthLeader, setMonthLeader] = useState<string | null>(null);

  useEffect(() => {
    // Simple accroche : si le classement ne répond pas, la ligne n'apparaît pas
    fetch(`${import.meta.env.VITE_BACKEND_URL}/api/ranking?${new URLSearchParams(currentMonth())}`)
      .then((response) => response.json())
      .then((ranking) => setMonthLeader(ranking[0]?.pseudo ?? null))
      .catch(() => setMonthLeader(null));
  }, []);
  // Arrivé par QR code, le code est déjà bon : on ne le redemande que si la salle n'existe pas
  const hideRoomCode = scannedRoom && Boolean(roomCode) && roomExists !== false;
  const [roomOptions, setRoomOptions] = useState({
    roomType: 'Titre/Artiste',
    lyricsGame: false,
    lyricsAutoNext: true,
    lyricsAnswerDelay: 10,
    lyricsNextDelay: 15,
    yearGame: false,
    yearAnswerSeconds: 15,
    whoGame: false,
    whoPickSeconds: 60,
    whoRounds: 3,
    whoNextSeconds: 15,
    whoFamily: 'standard',
    pointsCorrect: 10,
    pointsWrong: 9,
    penaltyDelay: 5,
    correctAnswerDelay: 1,
    saveRoom: true,
  });

  // Fonction pour vérifier l'existence de la salle en temps réel
  const checkRoomExistsRealTime = async (code) => {
    if (!code || code.length < 5) {
      setRoomExists(null);
      return;
    }

    setCheckingRoom(true);
    
    try {
      const exists = await fetchRoomExists(code);
      setServerUnreachable(false);
      setRoomExists(exists);
    } catch (err) {
      setServerUnreachable(true);
      setRoomExists(false);
    } finally {
      setCheckingRoom(false);
    }
  };

  // Debounce pour éviter trop de requêtes
  useEffect(() => {
    const timer = setTimeout(() => {
      checkRoomExistsRealTime(roomCode);
    }, 500); // Attendre 500ms après la dernière frappe

    return () => clearTimeout(timer);
  }, [roomCode]);

  // Récupérer les valeurs de roomCode et pseudo depuis le localStorage si le client s'est déjà connecté auparavant
  const handleInitialLoad = useEffectEvent(() => {
    // D'abord, vérifier si un code de salle est passé en paramètre URL
    const roomFromUrl = searchParams.get('room');
    
    const savedRoomCode = storage.getItem('roomCode');
    const savedPseudo = storage.getItem('pseudo');

    // Restaurer le pseudo s'il existe
    if (savedPseudo) {
      setPseudo(savedPseudo);
    }

    // Priorité au paramètre URL, sinon localStorage
    if (roomFromUrl) {
      setRoomCode(roomFromUrl.toUpperCase());
      setScannedRoom(true);
      setShowJoinForm(true);
      // Nettoyer l'URL pour ne pas garder le paramètre visible
      setSearchParams({});
      
      // Scroller vers le champ pseudo après un court délai pour laisser le temps au rendu
      setTimeout(() => {
        const pseudoInput = document.querySelector<HTMLElement>('input[type="text"][maxLength="30"]');
        if (pseudoInput) {
          pseudoInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
          pseudoInput.focus();
        }
      }, 100);
    } else if (savedRoomCode) {
      setRoomCode(savedRoomCode);
    }
  });

  useEffect(() => {
    handleInitialLoad();
  }, []); // Exécuter une seule fois au montage

  // Rejoindre en tant que client
  const handleJoinRoom = async () => {
    // Vérifier les champs séparément
    if (!roomCode && !pseudo) {
      info('Le code de la salle et votre pseudo doivent être renseignés.');
      return;
    }
    
    if (!roomCode) {
      info('Veuillez saisir un code de salle.');
      return;
    }
    
    if (!pseudo) {
      info('Veuillez saisir un pseudo.');
      return;
    }
    
    // Vérifier si le joueur a été kické de cette salle auparavant
    const wasKicked = storage.getItem('kicked_from_' + roomCode) === 'true';
    
    if (wasKicked) {
      warning('Vous avez été expulsé de cette salle par l\'admin et ne pouvez pas la rejoindre à nouveau.');
      return;
    }

    // Vérifier l'existence de la salle
    const roomExists = await checkRoomExists(roomCode, error, setRoomCode);
    
    if (!roomExists) {
      return;
    }
    
    // La salle existe, on peut continuer
    enterFullscreen();
    storage.setItem('roomCode', roomCode);
    storage.setItem('pseudo', pseudo);
    
    // La session admin est conservée : un autre onglet du navigateur peut animer la salle
    
    // Mettre à jour l'état global de la salle active
    setActiveRoomCode(roomCode);
    
    // Rediriger vers la page client
    navigate(`/client?roomCode=${encodeURIComponent(roomCode)}&pseudo=${encodeURIComponent(pseudo)}`);
  };
  
  // Connexion admin
  const handleAdminLogin = async () => {
    try {
      await login(adminPassword);
      setAdminPassword('');
      success('Connexion réussie !');
      // La carte du patron passe en haut de page
      window.scrollTo({ top: 0, behavior: 'smooth' });
      
      // Si on est admin, on n'est plus client
      storage.removeItem('roomCode');
      storage.removeItem('pseudo');
    } catch (err) {
      error(err.message);
    }
  };

  // Exemple de création de salle (ou navigation vers AdminRoomView)
  const handleCreateRoom = () => {
    if (isAdminAuthenticated) {
      setShowCreateRoomDialog(true);
    }
  };

  // Gérer les changements dans les options de la salle
  const handleOptionChange = (e) => {
    const { name, value, type, checked } = e.target;
    setRoomOptions(prevOptions => ({
      ...prevOptions,
      [name]: type === 'checkbox' 
        ? checked 
        : (type === 'number' 
          ? (name === 'correctAnswerDelay' ? parseFloat(value) : parseInt(value, 10))
          : value)
    }));
  };

  // Les modes de jeu sont des salles Standard : bonne ou mauvaise réponse
  const handleRoomTypeChange = ({ target: { value } }) => {
    const lyricsGame = value === LYRICS_GAME;
    const yearGame = value === YEAR_GAME;
    const whoGame = value === WHO_GAME;
    setRoomOptions(prevOptions => ({ ...prevOptions, lyricsGame, yearGame, whoGame, roomType: lyricsGame || yearGame || whoGame ? 'Standard' : value }));
  };

  // Fonction pour finaliser la création (pour l'instant, ferme juste le dialogue)
  const handleFinalizeCreateRoom = () => {
    console.log("Options de la salle :", roomOptions);
    // Ici, plus tard, on enverra les options au backend ou à AdminRoomView
    setShowCreateRoomDialog(false);
    navigate('/admin-room', { state: { roomOptions: { ...roomOptions, saveRoom: !operator && roomOptions.saveRoom } } });
  };

  // Fonction pour rejoindre en tant que spectateur
  const handleJoinAsSpectator = () => {
    if (!roomCode || !roomExists) {
      error('Code de salle invalide');
      return;
    }
    
    // Naviguer vers la vue spectateur
    navigate(`/spectator/${roomCode}`);
  };

  const adminCard = (
    <Card className={`${cardPadding} tw:animate-slide-up tw:[animation-delay:0.4s]`}>
      <div className="tw:mb-3 tw:flex tw:items-center tw:justify-between tw:gap-3 tw:phone-short:mb-2">
        <h2 className={`${titleClass} tw:mb-0!`}>La cave du patron</h2>
        <span aria-hidden="true" className="tw:flex tw:size-10 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-full tw:border-2 tw:border-solid tw:border-black/10 tw:phone-short:size-8 tw:dark:border-white/70">👤</span>
      </div>
      {!isAdminAuthenticated ? (
        <div>
          <form
            className="tw:flex tw:flex-col tw:items-stretch tw:gap-3 tw:md:items-start"
            onSubmit={(e) => {
              e.preventDefault();
              handleAdminLogin();
            }}
          >
            <input
              type="text"
              name="username"
              value="admin"
              className="tw:hidden"
              readOnly
              autoComplete="username"
            />
            <Input
              type="password"
              placeholder="Mot de passe admin"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              className="tw:py-3"
              autoComplete="current-password"
              autoFocus
            />
            <Button type="submit" variant="secondary" size="lg">
              Se connecter en tant qu'admin
            </Button>
          </form>
        </div>
      ) : (
        <div className="tw:flex tw:flex-col tw:items-stretch tw:gap-3 tw:md:items-start">
          <div>Vous êtes authentifié en tant qu'admin.</div>
          <Button size="lg" onClick={handleCreateRoom}>
            Créer une salle
          </Button>
        </div>
      )}
    </Card>
  );

  return (
    <div className="home-view tw:mx-auto tw:flex tw:w-full tw:max-w-[1200px] tw:flex-col tw:gap-[clamp(1.5rem,3vw,2.5rem)] tw:p-[clamp(1.5rem,5vw,3rem)]     tw:phone-short:gap-3 tw:phone-short:py-3 tw:max-[601px]:compact:gap-2!">
      {/* Sur téléphone, le logo ne prend que la hauteur libre : l'en-tête l'affiche déjà */}
      <img className="tw:-mb-[clamp(0.75rem,2vw,1.5rem)] tw:max-h-21 tw:min-h-0 tw:w-full tw:grow tw:basis-0 tw:object-contain tw:animate-slide-up tw:[animation-delay:0.1s] tw:min-[601px]:h-[clamp(96px,16vh,180px)] tw:min-[601px]:max-h-none tw:min-[601px]:grow-0 tw:min-[601px]:basis-auto" src={brandAssets.logo} alt={`Logo ${brand.name}`} />
      <h1 className="tw:mt-0 tw:mb-4 tw:text-center tw:text-[1.3rem] tw:font-bold tw:leading-tight tw:tracking-tight tw:animate-slide-up tw:[animation-delay:0.2s] tw:phone-short:mb-0 tw:phone-short:text-[1.15rem] tw:min-[601px]:mb-10 tw:min-[601px]:text-[clamp(2rem,5vw,3.2rem)]">Prêt(e) pour un blindtest ? 😏</h1>
      
      {/* Connecté, le patron trouve « Créer une salle » sans défiler */}
      {isAdminAuthenticated && adminCard}

      {/* Le patron connecté n'ouvre le formulaire joueur qu'à la demande */}
      {isAdminAuthenticated && !showJoinForm ? (
        <button type="button" className={foldButtonClass} onClick={() => setShowJoinForm(true)}>
          🎮 Rejoindre une salle
        </button>
      ) : (
      <Card className={`${cardPadding} tw:animate-slide-up tw:[animation-delay:0.3s]`}>
        <h2 className={titleClass}>{hideRoomCode ? `Rejoindre la salle ${roomCode}` : 'Rejoindre une salle'}</h2>
        {/* Formulaire : la touche « Entrée » du clavier rejoint la salle */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleJoinRoom();
          }}
        >
          <div className="tw:flex tw:flex-col tw:gap-2">
            {!hideRoomCode && (
              <Field label="Code de la salle :" className={fieldClass}>
                <div className="tw:relative tw:flex tw:items-center">
                  <input
                    type="text"
                    className={`${inputClass} ${inputPadding} ${
                      roomCode.length === 5 ? (
                        checkingRoom ? 'tw:border-warning!' : serverUnreachable ? 'tw:border-orange-500!' : (
                          roomExists ? 'tw:border-success!' : 'tw:border-danger!'
                        )
                      ) : ''
                    }`}
                    maxLength={5}
                    autoCapitalize="characters"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                    value={roomCode}
                    onChange={(e) => {
                      // Une fois corrigé à la main, le champ reste affiché
                      setScannedRoom(false);
                      setRoomCode(e.target.value.toUpperCase());
                    }}
                  />
                  {checkingRoom && (
                    <span className="tw:pointer-events-none tw:absolute tw:right-3 tw:text-sm tw:animate-pulse">⏳</span>
                  )}
                  {roomCode.length === 5 && !checkingRoom && (
                    <span className="tw:pointer-events-none tw:absolute tw:right-3 tw:text-sm">
                      {serverUnreachable ? '⚠️' : roomExists ? '✅' : '❌'}
                    </span>
                  )}
                </div>
                {roomExists === false && roomCode.length === 5 && (
                  serverUnreachable
                    ? <small className="tw:mt-1 tw:block tw:text-sm tw:text-orange-700 tw:dark:text-orange-400">Serveur injoignable</small>
                    : <small className="tw:mt-1 tw:block tw:text-sm tw:text-danger">Cette salle n'existe pas</small>
                )}
              </Field>
            )}

            <Field label="Pseudo :" className={fieldClass}>
              <Input
                type="text"
                placeholder="30 caractères max"
                className={inputPadding}
                maxLength={30}
                enterKeyHint="go"
                value={pseudo}
                onChange={(e) => setPseudo(e.target.value)}
              />
            </Field>
          </div>

          <div className="tw:mt-3 tw:flex tw:flex-col tw:gap-3 tw:phone-short:gap-2">
            <Button type="submit" size="lg" className={joinButtonClass}>
              Rejoindre en tant que joueur
            </Button>

            {/* Bouton spectateur conditionnel */}
            {roomExists && (
              <Button variant="outline" size="lg" className={joinButtonClass} onClick={handleJoinAsSpectator}>
                👁️ Regarder en spectateur
              </Button>
            )}
          </div>
        </form>
      </Card>
      )}

      {monthLeader && (
        <Link to="/classement" className={`${linkClass} tw:self-center tw:text-center`}>
          👑 {brand.leaderTitle || 'Numéro 1'} du mois : <strong>{monthLeader}</strong>
        </Link>
      )}

      {!isAdminAuthenticated && (showAdminLogin ? adminCard : (
        <button type="button" className={foldButtonClass} onClick={() => setShowAdminLogin(true)}>
          🔑 La cave du patron
        </button>
      ))}

      <footer className="tw:mt-auto tw:text-center tw:italic tw:text-ink-soft tw:animate-slide-up tw:phone-short:text-sm tw:dark:text-white/60">
        {/* Lien Instagram ajouté */}
        <div>
          Suivez {brand.name} sur{' '}
          <a
            href={brand.instagram.url}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClass}
          >
            Instagram
            <img 
              src="https://cdn.jsdelivr.net/gh/walkxcode/dashboard-icons/png/instagram.png" 
              alt="Instagram icon" 
              className="tw:ml-[0.3em] tw:h-[1em]"
            />
          </a>
        </div>
        <div>
          Made with 💖 (and 🍺) by <a 
            href="https://naposky.com" 
            target="_blank" 
            rel="noopener noreferrer"
            className={linkClass}
          >NapoSky</a>
        </div>
      </footer>

      {/* Dialogue de création de salle */}
      <Modal
        open={showCreateRoomDialog}
        title="Options de la nouvelle salle"
        description={<span className="tw:sr-only">Configurez les options pour la nouvelle salle de blindtest.</span>}
        onClose={() => setShowCreateRoomDialog(false)}
        className="tw:[&_p]:m-0"
        footer={(
          <>
            <Button variant="secondary" onClick={() => setShowCreateRoomDialog(false)}>Annuler</Button>
            <Button onClick={handleFinalizeCreateRoom}>Créer la salle</Button>
          </>
        )}
      >
        <Field label="Type de blindtest :">
          <select 
            name="roomType" 
            className={inputClass}
            value={roomOptions.lyricsGame ? LYRICS_GAME : roomOptions.yearGame ? YEAR_GAME : roomOptions.whoGame ? WHO_GAME : roomOptions.roomType} 
            onChange={handleRoomTypeChange}
            autoFocus
          >
            <option value="Standard">Standard</option>
            <option value="Titre/Artiste">Titre/Artiste</option>
            <option value={LYRICS_GAME}>Finis les paroles</option>
            <option value={YEAR_GAME}>Quelle année ?</option>
            <option value={WHO_GAME}>Qui a mis ça ? (Spotify uniquement)</option>
          </select>
          {roomOptions.lyricsGame && (
            <small className="tw:mt-1 tw:block tw:opacity-75">
              La musique se coupe avant une ligne : le premier qui buzze chante la suite. Spotify ou YouTube est nécessaire.
            </small>
          )}
          {roomOptions.whoGame && (
            <small className="tw:mt-1 tw:block tw:opacity-75">
              Chacun choisit en secret un thème et un morceau sur son téléphone, puis tout le monde devine : 1 point pour la personne, 1 point pour le thème. Spotify est nécessaire, et c’est mieux à partir de 4 joueurs.
            </small>
          )}
        </Field>

        {roomOptions.whoGame && (
          <>
          <Field label="Thèmes :" htmlFor="whoFamily" hint="Modifiable aussi pendant la partie.">
            <select id="whoFamily" name="whoFamily" className={inputClass} value={roomOptions.whoFamily} onChange={handleOptionChange}>
              {Object.entries(whoFamilies).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label="Nombre de manches :" htmlFor="whoRounds" hint="À chaque manche, quatre nouveaux thèmes et un nouveau morceau par joueur.">
            <Input type="number" id="whoRounds" name="whoRounds" value={roomOptions.whoRounds} onChange={handleOptionChange} min="1" max="20" />
          </Field>
          <Field
            label="Temps pour choisir un morceau (secondes) :"
            htmlFor="whoPickSeconds"
            hint="La musique part avant la fin si tout le monde a choisi. Réglable aussi pendant la partie."
          >
            <Input
              type="number"
              id="whoPickSeconds"
              name="whoPickSeconds"
              value={roomOptions.whoPickSeconds}
              onChange={handleOptionChange}
              min="15"
              max="300"
            />
          </Field>
          <Field label="Temps après chaque réponse (secondes) :" htmlFor="whoNextSeconds" hint="Ensuite, le morceau suivant démarre tout seul.">
            <Input type="number" id="whoNextSeconds" name="whoNextSeconds" value={roomOptions.whoNextSeconds} onChange={handleOptionChange} min="5" max="120" />
          </Field>
          </>
        )}

        {roomOptions.yearGame && (
          <Field
            label="Temps pour répondre (secondes) :"
            htmlFor="yearAnswerSeconds"
            hint="Chacun choisit une année sur son téléphone pendant le refrain. L’année exacte rapporte tous les points, puis 10 % de moins par année d’écart. Au gong, l’année affichée sur le curseur compte automatiquement. Spotify ou YouTube est nécessaire."
          >
            <Input
              type="number"
              id="yearAnswerSeconds"
              name="yearAnswerSeconds"
              value={roomOptions.yearAnswerSeconds}
              onChange={handleOptionChange}
              min="5"
              max="120"
            />
          </Field>
        )}

        {roomOptions.lyricsGame && (
          <>
            <Field label="Temps pour buzzer après la coupure (secondes) :">
              <Input
                type="number"
                name="lyricsAnswerDelay"
                min={3}
                max={60}
                value={roomOptions.lyricsAnswerDelay}
                onChange={handleOptionChange}
              />
            </Field>

            <label className="tw:mb-3 tw:flex tw:items-center tw:gap-2">
              <input
                type="checkbox"
                name="lyricsAutoNext"
                className="tw:size-4 tw:shrink-0 tw:accent-brand"
                checked={roomOptions.lyricsAutoNext}
                onChange={handleOptionChange}
              />
              Morceau suivant automatique quand quelqu'un a trouvé
            </label>

            {roomOptions.lyricsAutoNext && (
              <Field label="Délai avant le morceau suivant (secondes) :">
                <Input
                  type="number"
                  name="lyricsNextDelay"
                  min={3}
                  max={60}
                  value={roomOptions.lyricsNextDelay}
                  onChange={handleOptionChange}
                />
              </Field>
            )}
          </>
        )}

        {!roomOptions.whoGame && (
        <>
        <Field label="Points par bonne réponse :">
          <Input 
            type="number" 
            name="pointsCorrect" 
            value={roomOptions.pointsCorrect} 
            onChange={handleOptionChange} 
            min="1"
          />
        </Field>

        <Field label="Points retirés par mauvaise réponse :">
          <Input 
            type="number" 
            name="pointsWrong" 
            value={roomOptions.pointsWrong} 
            onChange={handleOptionChange} 
            min="0"
          />
        </Field>

        <Field label="Pénalité de buzzer (secondes) :">
          <Input 
            type="number" 
            name="penaltyDelay" 
            value={roomOptions.penaltyDelay} 
            onChange={handleOptionChange} 
            min="0"
          />
        </Field>

        <Field label="Délai après bonne réponse (secondes) :">
          <Input 
            type="number" 
            name="correctAnswerDelay" 
            value={roomOptions.correctAnswerDelay} 
            onChange={handleOptionChange} 
            min="0"
            step="0.1"
          />
        </Field>
        </>
        )}

        <div className="tw:flex tw:items-start tw:gap-2">
          <input 
            type="checkbox" 
            name="saveRoom" 
            className="tw:peer tw:mt-1 tw:size-4 tw:shrink-0 tw:accent-brand" 
            id="saveRoomCheck"
            checked={!operator && roomOptions.saveRoom} 
            onChange={handleOptionChange}
            disabled={operator}
          />
          <label className="tw:m-0 tw:peer-disabled:opacity-60" htmlFor="saveRoomCheck">
            Sauvegarder la session après fermeture
            {operator && (
              <span className="tw:ml-2 tw:text-ink-soft tw:dark:text-ink-soft-dark">(Non disponible pour les opérateurs)</span>
            )}
          </label>
        </div>
      </Modal>

    </div>
  );
}

export default HomePage;
