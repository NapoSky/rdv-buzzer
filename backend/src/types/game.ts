export interface RoomOptions {
  roomType: 'Standard' | 'Titre/Artiste';
  pointsCorrect: number;
  pointsWrong: number;
  penaltyDelay: number;
  correctAnswerDelay: number;
  saveRoom: boolean;
  spotifyEnabled: boolean;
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
  /** « Qui a mis ça ? » : salle Standard où chacun propose un morceau en secret depuis son téléphone. */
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
}

export interface Player {
  pseudo: string;
  score: number;
  isAdmin: boolean;
  buzzed: boolean;
  disconnected: boolean;
  penalty?: { remainingMs: number; duration: number; isPenalty: boolean; frozen: boolean };
}

export type SavedPlayer = Pick<Player, 'pseudo' | 'score' | 'isAdmin'>;

export interface PlaylistInfo {
  id: string;
  name: string;
  artworkUrl?: string | null;
  position: number;
  total: number;
  remaining: number;
}

export interface Track {
  id?: string;
  artist?: string;
  title?: string;
  artworkUrl?: string;
  /** Sortie de l'album joué, donnée par Spotify. Réservée à l'admin, comme le reste de la réponse. */
  releaseYear?: number;
  playlistInfo?: PlaylistInfo | null;
  /** Titre et artiste donnés d'office : dans ce mode de jeu, on cherche autre chose. */
  given?: boolean;
}

/** Morceau trouvé par la recherche Spotify. */
export interface FoundTrack {
  id: string;
  artist: string;
  title: string;
  artworkUrl?: string;
  durationMs: number;
}

export interface TrackSearch {
  tracks: FoundTrack[];
  more: boolean;
  /** Première playlist publique trouvée, lisible par `playlistTracks`. */
  playlist?: { id: string; name: string };
  /** Pour Spotify, la recherche vise une playlist plutôt qu'un titre. */
  playlistFirst?: boolean;
}

/** Position du lecteur, relevée à l'instant `at`. */
export interface Playback {
  trackId: string;
  positionMs: number;
  durationMs: number;
  playing: boolean;
  at: number;
}

export interface RoomState {
  code: string;
  adminId: string | null;
  players: Record<string, Player>;
  paused: boolean;
  firstBuzz: string | null;
  lastBuzz: object | null;
  lastJudgment?: {
    id: string;
    playerId: string;
    points: number;
    penalty?: Player['penalty'];
    artistFound: boolean;
    titleFound: boolean;
    trackChangedAt?: number;
    lyricsRemainingMs?: number;
  };
  judgmentInProgress: boolean;
  options: RoomOptions;
  currentTrack: Track | null;
  artistFound: boolean;
  titleFound: boolean;
  trackIsFullyFound: boolean;
  spotifyConnected: boolean;
  trackChangedAt?: number;
  playback?: Playback;
  _persistedPlayers?: SavedPlayer[];
  /** Clé par pseudo, connue du seul téléphone qui tient la place. Jamais diffusée ni persistée. */
  seatKeys?: Map<string, string>;
}

export interface SavedRoom {
  code: string;
  options?: RoomOptions;
  players?: SavedPlayer[];
  paused?: boolean;
  lastUpdated?: number;
}

export interface RankingEntry extends SavedPlayer {
  timestamp?: string;
  roomCode?: string;
}
