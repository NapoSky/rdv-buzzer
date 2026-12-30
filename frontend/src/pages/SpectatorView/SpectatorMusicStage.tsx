import React, { useState } from 'react';
import type { Track } from '../../types/game';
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
  if (split) return 'tw:basis-[calc(50%-1vw)] tw:flex-col tw:gap-[0.5vh] tw:min-h-[19vh] tw:tracking-[0.1em] tw:text-[5.5vh] tw:spec-md:text-[min(5.5vh,6.5vw)]';
  if (compact) return cn('tw:basis-[calc(50%-1vw)] tw:gap-[1.5vw] tw:min-h-[10vh]', length > 48 ? 'tw:text-[3vh] tw:spec-md:text-[min(3vh,4vw)]' : 'tw:text-[4.5vh] tw:spec-md:text-[min(4.5vh,5.5vw)]');
  return cn('tw:basis-full tw:gap-[1.5vw] tw:min-h-[15vh]',
    length > 48 ? 'tw:text-[4.5vh] tw:spec-md:text-[min(4.5vh,5.5vw)]'
      : length > 24 ? 'tw:text-[6vh] tw:spec-md:text-[min(6vh,7vw)]'
        : 'tw:text-[8vh] tw:spec-md:text-[min(8vh,9vw)]');
}

// Carte face cachée, façon jeu télé
function RevealCard({ kind, value = '', revealed, split, compact }: RevealCardProps) {
  const card = CARDS[kind];

  // La réponse n'est rendue qu'une fois trouvée ; la clé relance le retournement
  return (
    <div
      className={cn(
        'tw:relative tw:flex tw:min-w-0 tw:grow tw:shrink tw:items-center tw:justify-center tw:overflow-hidden tw:rounded-[24px] tw:border-[5px] tw:border-solid tw:px-[2vw] tw:py-[1vh] tw:text-center tw:font-black tw:leading-[1.1] tw:text-white tw:shadow-[0_10px_28px_rgba(0,0,0,0.35)] tw:wrap-anywhere tw:[text-shadow:0_4px_14px_rgba(0,0,0,0.4)]',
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
          <span className={cn('tw:leading-none', split && 'tw:text-[8vh] tw:spec-md:text-[min(8vh,10vw)]')}>{card.icon}</span>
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
  artistRevealed: boolean;
  titleRevealed: boolean;
  spinning: boolean;
  waiting: boolean;
};

function SpectatorMusicStage({ roomCode, track, lyricsWanted, artistRevealed, titleRevealed, spinning, waiting }: SpectatorMusicStageProps) {
  const [artworkFailed, setArtworkFailed] = useState(false);
  const { playlistInfo } = track;
  const showArtwork = artistRevealed && titleRevealed && track.artworkUrl && !artworkFailed;
  // Demandées dès que tout est trouvé, affichées une fois les cartes retournées
  const lyrics = useRoomLyrics(roomCode, lyricsWanted);
  const showLyrics = artistRevealed && titleRevealed && lyrics;

  const vinylClass = cn('tw:h-full', waiting && 'tw:[animation-play-state:paused]!');
  const coverClass = 'tw:aspect-square tw:h-full tw:min-w-0 tw:rounded-[20px] tw:object-cover tw:shadow-[0_16px_40px_rgba(0,0,0,0.4)]';
  const vinyl = <Vinyl spinning={spinning} className={cn(vinylClass, 'tw:relative tw:max-h-[48vh] tw:animate-vinyl-drop-late')} />;
  const revealedAny = artistRevealed || titleRevealed;

  return (
    <div className="tw:flex tw:min-h-0 tw:w-full tw:flex-1 tw:flex-col tw:items-center tw:gap-[2vh] tw:spec-md:flex-none">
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
        <div className={cn('tw:text-center tw:text-[3.4vh] tw:font-extrabold', showArtwork && 'tw:text-white tw:[text-shadow:0_3px_12px_rgba(0,0,0,0.6)]')}>
          📀 {playlistInfo.name}
          {playlistInfo.total > 0 && ` · ${playlistInfo.position}/${playlistInfo.total}`}
        </div>
      )}

      <div className="tw:flex tw:min-h-0 tw:w-full tw:flex-[1_1_0] tw:items-center tw:justify-center tw:gap-[3vw] tw:spec-md:h-[min(28vh,33vw)] tw:spec-md:flex-none">
        {/* Jaquette de la playlist (Spotify) : YouTube n'en fournit pas */}
        {playlistInfo?.artworkUrl && (
          <img
            className={cn(coverClass, 'tw:max-h-[48vh]')}
            src={playlistInfo.artworkUrl}
            alt="Jaquette de la playlist"
            onError={(e) => { e.currentTarget.src = '/default-album-art.png'; }}
          />
        )}
        {showArtwork ? (
          // La jaquette est posée devant, le disque dépasse sur la droite
          <div className="tw:relative tw:aspect-[1.55] tw:h-full tw:max-h-[48vh]">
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

      {/* Côte à côte tant que rien n'est trouvé : la platine gagne la hauteur */}
      <div className="tw:flex tw:w-full tw:flex-wrap tw:gap-x-[2vw] tw:gap-y-[2vh]">
        <RevealCard kind="artist" value={track.artist} revealed={artistRevealed} split={!revealedAny} compact={Boolean(showLyrics)} />
        <RevealCard kind="title" value={track.title} revealed={titleRevealed} split={!revealedAny} compact={Boolean(showLyrics)} />
      </div>

      {showLyrics && <SpectatorLyrics {...showLyrics} complete={Boolean(showArtwork)} />}
    </div>
  );
}

export default SpectatorMusicStage;
