import React, { useEffect, useState } from 'react';
import type { LyricsRound, Track, YearRound } from '../../types/game';
import LyricsGap from '../../components/shared/LyricsGap';
import RoundClock from '../../components/shared/RoundClock';
import { cn } from '../../components/ui/cn';
import SpectatorLyrics, { useRoomLyrics } from './SpectatorLyrics';
import Vinyl from './Vinyl';

type RevealCardProps = { kind: 'artist' | 'title'; value?: string; revealed: boolean; split: boolean; compact: boolean };

const CARDS = {
  artist: { icon: '🎤', label: 'ARTISTE', colors: 'tw:border-[#a78bfa] tw:bg-[linear-gradient(135deg,#7c3aed,#3b1179)]', sweep: 'tw:after:animate-card-sweep' },
  title: { icon: '🎵', label: 'TITRE', colors: 'tw:border-[#fbbf24] tw:bg-[linear-gradient(135deg,#d97706,#7c2d12)]', sweep: 'tw:after:animate-card-sweep-late' }
};

// `compact` : avec les paroles, les deux cartes se serrent sur une ligne
function cardSize(split: boolean, compact: boolean, length: number) {
  if (split) return 'tw:basis-[calc(50%-1vw)] tw:flex-col tw:gap-[0.5vh] tw:min-h-[19vh] tw:tracking-[0.1em] tw:text-[min(5.5vh,calc(6.5*var(--u)))]';
  if (compact) return cn('tw:basis-[calc(50%-1vw)] tw:gap-[1.5vw] tw:min-h-[10vh]',
    length > 48 ? 'tw:text-[min(3vh,calc(5*var(--u)))]'
      // Dans une colonne étroite, un nom long s'étalait sur quatre lignes
      : length > 24 ? 'tw:text-[min(4.5vh,calc(4.5*var(--u)))]'
        : 'tw:text-[min(4.5vh,calc(6*var(--u)))]');
  return cn('tw:basis-full tw:gap-[1.5vw] tw:min-h-[15vh]',
    length > 48 ? 'tw:text-[min(4.5vh,calc(6.5*var(--u)))]'
      : length > 24 ? 'tw:text-[min(6vh,calc(8.5*var(--u)))]'
        : 'tw:text-[min(8vh,calc(11*var(--u)))]');
}

// Carte face cachée, façon jeu télé
function RevealCard({ kind, value = '', revealed, split, compact }: RevealCardProps) {
  const card = CARDS[kind];

  // La réponse n'est rendue qu'une fois trouvée ; la clé relance le retournement
  return (
    <div
      className={cn(
        'tw:relative tw:flex tw:min-w-0 tw:grow tw:shrink tw:items-center tw:justify-center tw:overflow-hidden tw:rounded-[24px] tw:border-[5px] tw:border-solid tw:px-[min(2vw,calc(2.5*var(--u)))] tw:py-[1vh] tw:text-center tw:font-black tw:leading-[1.1] tw:text-white tw:shadow-[0_10px_28px_rgba(0,0,0,0.35)] tw:wrap-anywhere tw:[text-shadow:0_4px_14px_rgba(0,0,0,0.4)]',
        cardSize(split, compact, revealed ? value.length : 0),
        revealed
          ? 'tw:border-[#4ade80] tw:bg-[#15913f] tw:animate-card-flip'
          // Un reflet passe sur une carte puis sur l'autre
          : cn(card.colors, card.sweep, "tw:after:absolute tw:after:inset-0 tw:after:content-[''] tw:after:bg-[linear-gradient(105deg,transparent_35%,rgba(255,255,255,0.3)_50%,transparent_65%)] tw:after:[transform:translateX(-100%)]"),
      )}
      key={revealed ? 'found' : 'hidden'}
    >
      {revealed ? value : (
        <>
          <span className={cn('tw:leading-none', split && 'tw:text-[min(8vh,calc(12*var(--u)))]')}>{card.icon}</span>
          <span>{card.label}</span>
        </>
      )}
    </div>
  );
}

type SpectatorMusicStageProps = {
  roomCode: string;
  track: Track;
  /** Tout est trouvé et les paroles sont autorisées, même si les cartes ne sont pas encore retournées. */
  lyricsWanted: boolean;
  wordByWord: boolean;
  artistRevealed: boolean;
  titleRevealed: boolean;
  spinning: boolean;
  waiting: boolean;
  /** « Finis les paroles » : les cartes restent sur une ligne du début à la fin, pour que rien ne saute. */
  oneLine: boolean;
  /** Musique coupée, en mode « Finis les paroles » : la ligne à deviner, puis la réponse. */
  gap: LyricsRound | null;
  /** La même manche, musique en cours : les paroles défilent avec la ligne à deviner masquée. */
  singing: LyricsRound | 'year' | null;
  /** « Quelle année ? » : le compte à rebours sur les paroles, puis l'année. */
  year: YearRound | null;
  playerCount: number;
};

// Le temps de lire la réponse, avant de rendre la place aux paroles qui défilent
const ANSWER_SHOWN_MS = 6000;

function SpectatorMusicStage({ roomCode, track, lyricsWanted, wordByWord, artistRevealed, titleRevealed, spinning, waiting, oneLine, gap, singing, year, playerCount }: SpectatorMusicStageProps) {
  const [artworkFailed, setArtworkFailed] = useState(false);
  const { playlistInfo } = track;
  const showArtwork = artistRevealed && titleRevealed && track.artworkUrl && !artworkFailed;
  // Demandées dès que tout est trouvé, affichées une fois les cartes retournées
  const lyrics = useRoomLyrics(roomCode, lyricsWanted, singing);
  const [answerRead, setAnswerRead] = useState(false);
  const revealed = gap?.phase === 'revealed';
  useEffect(() => {
    setAnswerRead(false);
    if (!revealed) return;
    const timeout = setTimeout(() => setAnswerRead(true), ANSWER_SHOWN_MS);
    return () => clearTimeout(timeout);
  }, [revealed]);
  const showGap = gap && !(answerRead && lyrics);
  const countdown = gap?.phase === 'cut' ? gap : year?.phase === 'playing' ? year : null;
  const yearResult = year?.phase === 'revealed' ? year : null;
  const showLyrics = !showGap && !yearResult && (singing || (artistRevealed && titleRevealed)) && lyrics;

  const vinylClass = cn('tw:h-full', waiting && 'tw:[animation-play-state:paused]!');
  const coverClass = 'tw:aspect-square tw:h-full tw:min-w-0 tw:rounded-[20px] tw:object-cover tw:shadow-[0_16px_40px_rgba(0,0,0,0.4)]';
  // Les deux visuels côte à côte doivent aussi tenir dans la largeur ; le duo jaquette + disque est plus large
  const singleMax = 'tw:max-h-[min(48vh,calc(44*var(--u)))]';
  const visualMax = showArtwork ? 'tw:max-h-[min(48vh,calc(36*var(--u)))]' : singleMax;
  const vinyl = <Vinyl spinning={spinning} className={cn(vinylClass, visualMax, 'tw:relative tw:animate-vinyl-drop-late')} />;
  const revealedAny = artistRevealed || titleRevealed;

  return (
    <div className="stage-units tw:flex tw:min-h-0 tw:w-full tw:flex-1 tw:flex-col tw:items-center tw:gap-[2vh] tw:spec-md:flex-none">
      {/* Tout est trouvé : la jaquette peut colorer la zone sans rien dévoiler */}
      {showArtwork && (
        <img
          className="tw:absolute tw:inset-[-15%] tw:z-[-1] tw:size-[130%] tw:object-cover tw:[filter:blur(40px)_saturate(1.6)_brightness(0.55)] tw:will-change-transform tw:animate-backdrop"
          src={track.artworkUrl}
          alt=""
        />
      )}
      {playlistInfo?.name && (
        // Le fond est sombre dans les deux thèmes
        <div className={cn('tw:text-center tw:text-[min(3.4vh,calc(7*var(--u)))] tw:font-extrabold', showArtwork && 'tw:text-white tw:[text-shadow:0_3px_12px_rgba(0,0,0,0.6)]')}>
          📀 {playlistInfo.name}
          {playlistInfo.total > 0 && ` · ${playlistInfo.position}/${playlistInfo.total}`}
        </div>
      )}

      <div className="tw:flex tw:min-h-0 tw:w-full tw:flex-[1_1_0] tw:items-center tw:justify-center tw:gap-[min(3vw,calc(5*var(--u)))] tw:spec-md:h-[min(28vh,33vw)] tw:spec-md:flex-none">
        {/* Jaquette de la playlist (Spotify) : YouTube n'en fournit pas */}
        {playlistInfo?.artworkUrl && (
          <img
            className={cn(coverClass, visualMax)}
            src={playlistInfo.artworkUrl}
            alt="Jaquette de la playlist"
            onError={(e) => { e.currentTarget.src = '/default-album-art.png'; }}
          />
        )}
        {countdown ? <RoundClock round={countdown} className={cn('tw:h-full', singleMax)} /> : showArtwork ? (
          // La jaquette est posée devant, le disque dépasse sur la droite
          <div className={cn('tw:relative tw:aspect-[1.55] tw:h-full', visualMax)}>
            {/* La musique continue : le disque sort de la pochette et tourne toujours */}
            <Vinyl spinning={spinning} className={cn(vinylClass, 'tw:absolute tw:top-0 tw:right-0 tw:animate-vinyl-slide')} />
            <img
              className={cn(coverClass, 'tw:absolute tw:top-0 tw:left-0 tw:animate-artwork-in')}
              src={track.artworkUrl}
              alt="Jaquette du morceau"
              onError={() => setArtworkFailed(true)}
            />
          </div>
        ) : vinyl}
      </div>

      {/* Côte à côte tant que rien n'est trouvé : la platine gagne la hauteur. Le compte à rebours de « Quelle année ? » prend toute la place */}
      {(!countdown || oneLine) && (
        <div className="tw:flex tw:w-full tw:flex-wrap tw:gap-x-[min(2vw,calc(3*var(--u)))] tw:gap-y-[2vh]">
          <RevealCard kind="artist" value={track.artist} revealed={artistRevealed} split={!revealedAny && !oneLine} compact={oneLine || Boolean(showLyrics || showGap || yearResult)} />
          <RevealCard kind="title" value={track.title} revealed={titleRevealed} split={!revealedAny && !oneLine} compact={oneLine || Boolean(showLyrics || showGap || yearResult)} />
        </div>
      )}

      {showGap && (
        <div className={cn(
          'tw:shrink-0 tw:text-center tw:text-[min(5.2vh,calc(7*var(--u)))] tw:font-extrabold tw:leading-[1.2] tw:animate-lyrics-in',
          showArtwork && 'tw:text-white tw:[--lyrics-answer:#fbbf24] tw:[text-shadow:0_3px_12px_rgba(0,0,0,0.6)]',
        )}>
          <LyricsGap round={gap!} />
        </div>
      )}

      {year?.phase === 'playing' && (
        <div className="tw:shrink-0 tw:text-center tw:text-[min(3.6vh,calc(6*var(--u)))] tw:font-extrabold">
          📅 De quelle année ? · {year.answered}/{playerCount} réponse{year.answered > 1 ? 's' : ''}
        </div>
      )}

      {yearResult && (
        <div className={cn('tw:w-full tw:shrink-0 tw:text-center tw:font-extrabold tw:leading-[1.2] tw:animate-lyrics-in', showArtwork && 'tw:text-white tw:[text-shadow:0_3px_12px_rgba(0,0,0,0.6)]')}>
          <p className={cn('tw:m-0 tw:text-[min(14vh,calc(20*var(--u)))] tw:leading-none tw:font-black tw:tabular-nums tw:dark:text-[#fbbf24]', showArtwork ? 'tw:text-[#fbbf24]' : 'tw:text-[#d97706]')}>{yearResult.year}</p>
          {yearResult.results?.slice(0, 3).map((result, rank) => (
            <p key={result.pseudo} className="tw:m-0 tw:truncate tw:text-[min(3.2vh,calc(5*var(--u)))]">
              {['🥇', '🥈', '🥉'][rank]} {result.pseudo} · {result.year} · +{result.points}
            </p>
          ))}
        </div>
      )}

      {showLyrics && <SpectatorLyrics {...showLyrics} wordByWord={wordByWord} complete={Boolean(showArtwork)} />}
    </div>
  );
}

export default SpectatorMusicStage;
