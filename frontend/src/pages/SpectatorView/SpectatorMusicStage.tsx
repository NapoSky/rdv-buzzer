import React, { useState } from 'react';
import type { Track } from '../../types/game';
import { brandAssets } from '../../config/brand';
import SpectatorLyrics, { useRoomLyrics } from './SpectatorLyrics';
import './SpectatorMusicStage.css';

type RevealCardProps = { kind: 'artist' | 'title'; value?: string; revealed: boolean };

const CARDS = {
  artist: { icon: '🎤', label: 'ARTISTE' },
  title: { icon: '🎵', label: 'TITRE' }
};

function RevealCard({ kind, value = '', revealed }: RevealCardProps) {
  const size = !revealed || value.length <= 24 ? 'short' : value.length <= 48 ? 'medium' : 'long';

  // La réponse n'est rendue qu'une fois trouvée ; la clé relance le retournement
  return (
    <div className={`reveal-card ${kind}-card ${size} ${revealed ? 'found' : ''}`} key={revealed ? 'found' : 'hidden'}>
      {revealed ? value : (
        <>
          <span className="reveal-card-icon">{CARDS[kind].icon}</span>
          <span>{CARDS[kind].label}</span>
        </>
      )}
    </div>
  );
}

function Vinyl({ spinning }: { spinning: boolean }) {
  return (
    <div className={`vinyl ${spinning ? '' : 'stopped'}`}>
      <div className="vinyl-disc" />
      <div className="vinyl-label">
        <img src={brandAssets.logo} alt="" />
      </div>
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

  return (
    <div className={`music-stage ${waiting ? 'waiting' : ''} ${showArtwork ? 'complete' : ''} ${showLyrics ? 'has-lyrics' : ''}`}>
      {/* Tout est trouvé : la jaquette peut colorer la zone sans rien dévoiler */}
      {showArtwork && <img className="music-stage-backdrop" src={track.artworkUrl} alt="" />}
      {playlistInfo?.name && (
        <div className="music-stage-header">
          📀 {playlistInfo.name}
          {playlistInfo.total > 0 && ` · ${playlistInfo.position}/${playlistInfo.total}`}
        </div>
      )}

      <div className="music-stage-visual">
        {/* Jaquette de la playlist (Spotify) : YouTube n'en fournit pas */}
        {playlistInfo?.artworkUrl && (
          <img
            className="music-stage-playlist"
            src={playlistInfo.artworkUrl}
            alt="Jaquette de la playlist"
            onError={(e) => { e.currentTarget.src = '/default-album-art.png'; }}
          />
        )}
        {showArtwork ? (
          <div className="music-stage-sleeve">
            {/* La musique continue : le disque sort de la pochette et tourne toujours */}
            <Vinyl spinning={spinning} />
            <img
              className="music-stage-artwork"
              src={track.artworkUrl}
              alt="Jaquette du morceau"
              onError={() => setArtworkFailed(true)}
            />
          </div>
        ) : (
          <Vinyl spinning={spinning} />
        )}
      </div>

      {/* Côte à côte tant que rien n'est trouvé : la platine gagne la hauteur */}
      <div className={`reveal-cards ${artistRevealed || titleRevealed ? '' : 'split'}`}>
        <RevealCard kind="artist" value={track.artist} revealed={artistRevealed} />
        <RevealCard kind="title" value={track.title} revealed={titleRevealed} />
      </div>

      {showLyrics && <SpectatorLyrics {...showLyrics} />}
    </div>
  );
}

export default SpectatorMusicStage;
