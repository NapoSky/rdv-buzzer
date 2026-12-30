import React from 'react';
import { PauseIcon, PlayIcon, TrackNextIcon, TrackPreviousIcon } from '@radix-ui/react-icons';
import Button from '../../ui/Button';
import { cn } from '../../ui/cn';

interface Props {
  playing: boolean;
  disabled: boolean;
  onPrevious: () => void;
  onToggle: () => void;
  onNext: () => void;
}

const control = 'tw:size-11! tw:rounded-full! tw:touch-manipulation tw:hover:translate-y-0 tw:active:scale-90 tw:disabled:opacity-40! tw:disabled:active:scale-100 tw:[&_svg]:size-5';
const skip = cn(control, 'tw:bg-[rgb(var(--brand-rgb)/0.12)]!');

const MusicControls = ({ playing, disabled, onPrevious, onToggle, onNext }: Props) => {
  const toggleLabel = playing ? 'Mettre la musique en pause' : 'Lancer la musique';

  return (
    <div className="tw:mr-2 tw:flex tw:shrink-0 tw:gap-1" role="group" aria-label="Lecture musicale">
      <Button variant="ghost" size="icon" className={skip} onClick={onPrevious} disabled={disabled} title="Piste précédente" aria-label="Piste précédente">
        <TrackPreviousIcon />
      </Button>
      <Button size="icon" className={control} onClick={onToggle} disabled={disabled} title={toggleLabel} aria-label={toggleLabel}>
        {playing ? <PauseIcon /> : <PlayIcon />}
      </Button>
      <Button variant="ghost" size="icon" className={skip} onClick={onNext} disabled={disabled} title="Piste suivante" aria-label="Piste suivante">
        <TrackNextIcon />
      </Button>
    </div>
  );
};

export default MusicControls;
