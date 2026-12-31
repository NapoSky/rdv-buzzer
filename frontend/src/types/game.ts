type RoomType = 'Standard' | 'Titre/Artiste';

export interface RoomOptions {
  roomType?: RoomType;
  spotifyEnabled?: boolean;
  musicProvider?: string | null;
  /** Absent : les paroles sont affichées. */
  lyricsEnabled?: boolean;
  /** Absent : la couleur suit le chant mot à mot quand les paroles le permettent. */
  lyricsWordByWord?: boolean;
  /** « Finis les paroles » : salle Standard où la musique se coupe avant une ligne à deviner. */
  lyricsGame?: boolean;
  /** Avance de la coupure ; absent : selon le service de musique. */
  lyricsCutLeadMs?: number;
  /** Absent : après une bonne réponse, le morceau suivant démarre tout seul. */
  lyricsAutoNext?: boolean;
  /** Secondes pour buzzer après la coupure ; absent : 10. */
  lyricsAnswerDelay?: number;
  /** Secondes entre une bonne réponse et le morceau suivant ; absent : 15. */
  lyricsNextDelay?: number;
  /** « Quelle année ? » : salle Standard où chacun choisit une année sur son téléphone. */
  yearGame?: boolean;
  /** Absent : le morceau suivant démarre après la révélation. */
  yearAutoNext?: boolean;
  /** Temps pour répondre ; absent : 15 secondes. */
  yearAnswerSeconds?: number;
  /** « Qui a mis ça ? » : chacun propose un morceau en secret depuis son téléphone. */
  whoGame?: boolean;
  /** « Qui a mis ça ? » : temps pour choisir son morceau ; absent : 60 secondes. */
  whoPickSeconds?: number;
  /** « Qui a mis ça ? » : temps pour deviner ; absent : 30 secondes. */
  whoAnswerSeconds?: number;
  /** Manches d'une partie, chacune avec ses thèmes et ses morceaux ; absent : 3. */
  whoRounds?: number;
  /** Temps entre une réponse et la suite ; absent : 15 secondes. */
  whoNextSeconds?: number;
  /** Famille de thèmes ; `standard` ou absent : wtf, chill et perso mélangés ; `tout` : toutes. */
  whoFamily?: 'standard' | 'tout' | 'wtf' | 'chill' | 'perso' | 'bureau' | 'potes' | 'soiree';
  pointsCorrect?: number;
  pointsWrong?: number;
  penaltyDelay?: number;
  correctAnswerDelay?: number;
  saveRoom?: boolean;
}

/** `before` et `words` arrivent à la coupure, `answer` à la révélation ; l'admin a tout dès le début. */
export interface LyricsRound {
  phase: 'loading' | 'skip' | 'choose' | 'listening' | 'playing' | 'cut' | 'revealed' | 'unavailable';
  before?: string;
  words?: number;
  answer?: string;
  /** Temps restant pour buzzer, puis avant le morceau suivant. */
  remainingMs?: number;
  running?: boolean;
  /** Durée totale du compte à rebours pour buzzer. */
  totalMs?: number;
  /** Personne n'a trouvé : un autre passage du morceau suit. */
  again?: boolean;
  /** Pour l'admin : le lecteur joue. */
  playing?: boolean;
  /** Heure locale de réception. */
  receivedAt?: number;
  cutAtMs?: number;
  leadMs?: number;
  hasPrevious?: boolean;
  hasNext?: boolean;
}

/** `year` et `results` arrivent à la révélation ; l'admin a l'année dès le début. */
export interface YearRound {
  id: string;
  phase: 'loading' | 'playing' | 'revealed' | 'unavailable';
  startYear?: number;
  totalMs?: number;
  remainingMs?: number;
  running?: boolean;
  /** Heure locale de réception. */
  receivedAt?: number;
  year?: number;
  doubtful?: boolean;
  yearSources?: { spotify: number; itunes: number };
  /** Du plus proche au plus éloigné. */
  results?: { pseudo: string; year: number; points: number }[];
  /** Réponse déjà donnée, rappelée à un joueur qui revient. */
  mine?: number;
}

export interface FoundTrack {
  id: string;
  artist: string;
  title: string;
  artworkUrl?: string;
}

/** Le même pour tous, admin compris : `answer` et `results` n'arrivent qu'à la révélation. */
export interface WhoRound {
  /** Change à chaque tirage de thèmes. */
  id: number;
  phase: 'lobby' | 'picking' | 'guessing' | 'revealed' | 'finished';
  round: number;
  rounds: number;
  themes: string[];
  /** Pseudos dont le morceau est choisi. */
  ready: string[];
  /** Au plus six pseudos, fixés au lancement du morceau. */
  candidates?: string[];
  /** Joueurs connectés pendant le choix. */
  expected?: number;
  /** Pour l'admin : pourquoi la musique n'est pas partie toute seule. */
  notice?: string;
  number: number;
  total: number;
  track?: FoundTrack;
  answered: number;
  totalMs?: number;
  remainingMs?: number;
  running?: boolean;
  /** Heure locale de réception. */
  receivedAt?: number;
  answer?: { who: string; theme: string };
  /** Du meilleur au moins bon, sans l'auteur du morceau. */
  results?: { pseudo: string; who?: string; theme?: string; points: number }[];
  /** Classement final, à la fin de la dernière manche. */
  ranking?: { pseudo: string; score: number }[];
  /** Ses propres choix, rappelés à un joueur qui revient. */
  mine?: { pick?: { theme: string; track: FoundTrack }; guess?: { who?: string; theme?: string } };
}

export interface Player {
  pseudo: string;
  score: number;
  isAdmin: boolean;
  buzzed: boolean;
  disconnected: boolean;
  penalty?: { remainingMs: number; duration: number; isPenalty: boolean; frozen: boolean };
  connected?: boolean;
}

export type Players = Record<string, Player>;

export interface Track {
  id?: string;
  title?: string;
  artist?: string;
  artworkUrl?: string;
  playlistInfo?: {
    id: string;
    name: string;
    artworkUrl?: string | null;
    position: number;
    total: number;
    remaining: number;
  } | null;
}

interface RoomSnapshot {
  options?: RoomOptions;
  paused?: boolean;
  players?: Players;
  adminPresent?: boolean;
  firstBuzzPlayer?: string | null;
  currentTrack?: Track | null;
  artistFound?: boolean;
  titleFound?: boolean;
  trackChangeDelayRemaining?: number;
}

export interface RoomAcknowledgement {
  error?: string;
  /** Jeton admin absent, expiré ou refusé. */
  unauthorized?: boolean;
  success?: boolean;
  dataSaved?: boolean;
}

export interface CreateRoomResponse extends RoomAcknowledgement {
  roomCode?: string;
  roomOptions?: RoomOptions;
  options?: RoomOptions;
}

export interface JoinRoomResponse extends RoomSnapshot, RoomAcknowledgement {
  roomCode?: string;
  closed?: boolean;
  undoJudgmentId?: string;
  buzzedBy?: string;
  playerToken?: string;
  penalty?: { remainingMs: number; duration: number; isPenalty: boolean; frozen: boolean };
}

export interface BuzzResponse extends RoomAcknowledgement {
  lateAttempt?: boolean;
  buzzedBy?: string;
  received?: boolean;
}

export interface RankingEntry {
  pseudo: string;
  score: number;
  timestamp?: string;
  roomCode?: string;
}
