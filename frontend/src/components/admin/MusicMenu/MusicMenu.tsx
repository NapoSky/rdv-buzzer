import React, { useEffect, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import Button from '../../ui/Button';
import { cn } from '../../ui/cn';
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
  /** Colour following the singing word by word, when the track has such timings. */
  wordByWord: boolean;
  onWordByWordChange: (enabled: boolean) => void;
}

function Toggle({ label, hint, checked, disabled, onChange }: {
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <DropdownMenu.CheckboxItem
      className="tw:group tw:flex tw:min-h-12 tw:cursor-pointer tw:select-none tw:items-center tw:justify-between tw:gap-3 tw:border-0 tw:border-t tw:border-solid tw:border-gray-500/30 tw:px-3 tw:py-1.5 tw:leading-[1.2] tw:outline-none tw:data-[highlighted]:bg-[rgb(var(--brand-rgb)/0.15)] tw:data-[disabled]:cursor-not-allowed tw:data-[disabled]:opacity-40"
      checked={checked}
      disabled={disabled}
      onCheckedChange={onChange}
      // The menu stays open so the new state is visible.
      onSelect={event => event.preventDefault()}
    >
      <span>{label}<small className="tw:block tw:opacity-70">{hint}</small></span>
      <span
        className="tw:relative tw:h-6 tw:w-11 tw:shrink-0 tw:rounded-xl tw:bg-[#9a9aa5] tw:transition-colors tw:after:absolute tw:after:top-[3px] tw:after:left-[3px] tw:after:size-[18px] tw:after:rounded-full tw:after:bg-white tw:after:transition-transform tw:after:content-[''] tw:group-data-[state=checked]:bg-brand tw:group-data-[state=checked]:after:translate-x-5"
        aria-hidden="true"
      />
    </DropdownMenu.CheckboxItem>
  );
}

const MusicMenu = ({ roomCode, trackId, activeId, connected, disabled, buzzed, onSelect, lyricsEnabled, onLyricsChange, wordByWord, onWordByWordChange }: Props) => {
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
        <Button
          variant="ghost"
          size="icon"
          className="tw:mr-4 tw:size-11! tw:rounded-full! tw:touch-manipulation tw:hover:translate-y-0 tw:active:scale-95 tw:max-[993px]:size-[50px]! tw:max-md:mr-1"
          disabled={disabled}
          title={label}
          aria-label={label}
        >
          <img className="tw:size-[30px]" src={active ? (connected ? active.connectedIcon : active.disconnectedIcon) : musicIcon} alt="" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="tw:z-[1040] tw:flex tw:origin-(--radix-dropdown-menu-content-transform-origin) tw:flex-col tw:gap-2 tw:rounded-[22px] tw:bg-white tw:p-2 tw:text-[#222] tw:shadow-[0_8px_28px_rgb(0_0_0/0.3)] tw:motion-safe:data-[state=open]:animate-music-bubble-open tw:dark:bg-surface-alt-dark tw:dark:text-[#eee]"
          sideOffset={6}
          collisionPadding={8}
        >
          <div className="tw:flex tw:gap-2">
            {[...musicProviders.values()].map((provider, index) => {
              const isActive = provider.id === activeId;
              // A room plays from one source at a time.
              const locked = !!active && !isActive;
              return (
                <DropdownMenu.Item
                  key={provider.id}
                  className={cn(
                    'tw:flex tw:w-[104px] tw:cursor-pointer tw:select-none tw:flex-col tw:items-center tw:gap-1 tw:rounded-2xl tw:px-1.5 tw:py-2.5 tw:text-center tw:leading-[1.2] tw:outline-none tw:data-[highlighted]:bg-[rgb(var(--brand-rgb)/0.15)] tw:data-[disabled]:cursor-not-allowed tw:data-[disabled]:opacity-40',
                    isActive && 'tw:shadow-[inset_0_0_0_2px_rgb(var(--brand-rgb)/0.6)]',
                  )}
                  disabled={locked}
                  onSelect={() => onSelect(provider.id)}
                >
                  <img
                    className={cn('tw:size-10 tw:motion-safe:animate-music-bubble-pop', index > 0 && 'tw:[animation-delay:120ms]!')}
                    src={isActive && connected ? provider.connectedIcon : provider.disconnectedIcon}
                    alt=""
                  />
                  <span>{provider.name}</span>
                  <small className="tw:opacity-70">{locked ? `Coupez ${active.name}` : isActive ? 'Actif' : 'Choisir'}</small>
                </DropdownMenu.Item>
              );
            })}
          </div>
          <Toggle label="Paroles" hint={LYRICS_HINTS[lyricsDetail] ?? 'Écran spectateur'} checked={lyricsEnabled} onChange={onLyricsChange} />
          <Toggle label="Mot à mot" hint="Couleur qui suit le chant" checked={wordByWord} disabled={!lyricsEnabled} onChange={onWordByWordChange} />
          <DropdownMenu.Arrow className="tw:fill-white tw:dark:fill-surface-alt-dark" width={16} height={8} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
};

export default MusicMenu;
