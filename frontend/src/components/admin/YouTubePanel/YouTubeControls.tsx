import React from 'react';
import { PauseIcon, PlayIcon, TrackNextIcon, TrackPreviousIcon } from '@radix-ui/react-icons';
import './YouTubeControls.css';
import { nextYouTubeVideo, previousYouTubeVideo, youtubePlayback } from '../../../services/music/youtube';

interface Props {
  roomCode: string;
  playing: boolean;
  disabled: boolean;
}

const YouTubeControls = ({ roomCode, playing, disabled }: Props) => {
  const toggleLabel = playing ? 'Mettre la musique en pause' : 'Lancer la musique';

  return (
    <div className="youtube-controls" role="group" aria-label="Lecture YouTube">
      <button type="button" onClick={previousYouTubeVideo} disabled={disabled} title="Piste précédente" aria-label="Piste précédente">
        <TrackPreviousIcon />
      </button>
      <button
        type="button"
        className="toggle"
        onClick={() => void (playing ? youtubePlayback.pause() : youtubePlayback.play())}
        disabled={disabled}
        title={toggleLabel}
        aria-label={toggleLabel}
      >
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>
      <button type="button" onClick={nextYouTubeVideo} disabled={disabled} title="Piste suivante" aria-label="Piste suivante">
        <TrackNextIcon />
      </button>
    </div>
  );
};

export default YouTubeControls;
