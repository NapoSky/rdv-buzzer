import React from 'react';
import { PauseIcon, PlayIcon, TrackNextIcon, TrackPreviousIcon } from '@radix-ui/react-icons';
import './MusicControls.css';

interface Props {
  playing: boolean;
  disabled: boolean;
  onPrevious: () => void;
  onToggle: () => void;
  onNext: () => void;
}

const MusicControls = ({ playing, disabled, onPrevious, onToggle, onNext }: Props) => {
  const toggleLabel = playing ? 'Mettre la musique en pause' : 'Lancer la musique';

  return (
    <div className="music-controls" role="group" aria-label="Lecture musicale">
      <button type="button" onClick={onPrevious} disabled={disabled} title="Piste précédente" aria-label="Piste précédente">
        <TrackPreviousIcon />
      </button>
      <button type="button" className="toggle" onClick={onToggle} disabled={disabled} title={toggleLabel} aria-label={toggleLabel}>
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>
      <button type="button" onClick={onNext} disabled={disabled} title="Piste suivante" aria-label="Piste suivante">
        <TrackNextIcon />
      </button>
    </div>
  );
};

export default MusicControls;
