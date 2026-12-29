import React, { useEffect, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import './MusicMenu.css';
import musicIcon from '../../../assets/icons/music.svg';
import { musicProviders } from '../../../services/music/providers';

interface Props {
  activeId: string | null;
  connected: boolean;
  disabled: boolean;
  buzzed: boolean;
  onSelect: (providerId: string) => void;
}

const MusicMenu = ({ activeId, connected, disabled, buzzed, onSelect }: Props) => {
  const [open, setOpen] = useState(false);
  const active = musicProviders.get(activeId ?? '');
  const label = active ? `Musique : ${active.name}` : 'Choisir la musique';

  useEffect(() => {
    // The bubble blocks outside taps, which would delay the judgment.
    if (buzzed) setOpen(false);
  }, [buzzed]);

  return (
    <DropdownMenu.Root open={open} onOpenChange={setOpen}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="btn btn-link p-0 me-3 spotify-button music-trigger"
          disabled={disabled}
          title={label}
          aria-label={label}
        >
          <img src={active ? (connected ? active.connectedIcon : active.disconnectedIcon) : musicIcon} alt="" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="music-bubble" sideOffset={6} collisionPadding={8}>
          {[...musicProviders.values()].map(provider => {
            const isActive = provider.id === activeId;
            // A room plays from one source at a time.
            const locked = !!active && !isActive;
            return (
              <DropdownMenu.Item
                key={provider.id}
                className={`music-bubble-item ${isActive ? 'active' : ''}`}
                disabled={locked}
                onSelect={() => onSelect(provider.id)}
              >
                <img src={isActive && connected ? provider.connectedIcon : provider.disconnectedIcon} alt="" />
                <span>{provider.name}</span>
                <small>{locked ? `Coupez ${active.name}` : isActive ? 'Actif' : 'Choisir'}</small>
              </DropdownMenu.Item>
            );
          })}
          <DropdownMenu.Arrow className="music-bubble-arrow" width={16} height={8} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
};

export default MusicMenu;
