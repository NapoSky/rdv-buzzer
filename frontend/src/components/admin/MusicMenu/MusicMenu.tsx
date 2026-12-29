import React, { useEffect, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import './MusicMenu.css';
import musicIcon from '../../../assets/icons/music.svg';
import { musicProviders } from '../../../services/music/providers';
import { getSocket } from '../../../services/socket/socketService';

// Ce que le spectateur n'aura pas pour le morceau en cours ; rien à signaler avec le mot à mot
const LYRICS_HINTS: Record<string, string> = {
  lines: 'Pas de mot à mot',
  plain: 'Paroles non synchronisées',
  none: 'Pas de paroles',
};

interface Props {
  roomCode: string;
  trackId?: string;
  activeId: string | null;
  connected: boolean;
  disabled: boolean;
  buzzed: boolean;
  onSelect: (providerId: string) => void;
  /** Lyrics on the spectator screen, whatever the provider. */
  lyricsEnabled: boolean;
  onLyricsChange: (enabled: boolean) => void;
}

const MusicMenu = ({ roomCode, trackId, activeId, connected, disabled, buzzed, onSelect, lyricsEnabled, onLyricsChange }: Props) => {
  const [open, setOpen] = useState(false);
  const [lyricsDetail, setLyricsDetail] = useState<string | null>(null);
  const active = musicProviders.get(activeId ?? '');
  const label = active ? `Musique : ${active.name}` : 'Choisir la musique';

  useEffect(() => {
    // The bubble blocks outside taps, which would delay the judgment.
    if (buzzed) setOpen(false);
  }, [buzzed]);

  useEffect(() => {
    setLyricsDetail(null);
    if (!open || !lyricsEnabled || !trackId) return;
    let stale = false;
    getSocket().emit('lyrics_detail', { roomCode }, (detail: string | null) => {
      if (!stale) setLyricsDetail(detail);
    });
    return () => { stale = true; };
  }, [open, lyricsEnabled, trackId, roomCode]);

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
          <div className="music-bubble-providers">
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
          </div>
          <DropdownMenu.CheckboxItem
            className="music-bubble-lyrics"
            checked={lyricsEnabled}
            onCheckedChange={onLyricsChange}
            // The menu stays open so the new state is visible.
            onSelect={event => event.preventDefault()}
          >
            <span>Paroles<small>{LYRICS_HINTS[lyricsDetail] ?? 'Écran spectateur'}</small></span>
            <span className="music-bubble-switch" aria-hidden="true" />
          </DropdownMenu.CheckboxItem>
          <DropdownMenu.Arrow className="music-bubble-arrow" width={16} height={8} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
};

export default MusicMenu;
