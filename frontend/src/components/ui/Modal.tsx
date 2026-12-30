import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Cross2Icon } from '@radix-ui/react-icons';
import { cn } from './cn';

const widths = { sm: 'tw:max-w-sm', md: 'tw:max-w-lg', lg: 'tw:max-w-3xl', xl: 'tw:max-w-6xl' };

export type ModalProps = React.PropsWithChildren<{
  open: boolean;
  title: React.ReactNode;
  description?: React.ReactNode;
  footer?: React.ReactNode;
  size?: keyof typeof widths;
  onClose?: () => void;
  // false : ni Échap ni un appui à côté ne ferment la fenêtre
  dismissible?: boolean;
  className?: string;
  bodyClassName?: string;
  // La fenêtre prend le focus à l'ouverture : aucun bouton n'est entouré d'office
  focusDialog?: boolean;
}>;

export default function Modal({ open, title, description, footer, size = 'md', onClose, dismissible = Boolean(onClose), className, bodyClassName, focusDialog, children }: ModalProps) {
  const keepOpen = (event: Event) => {
    if (!dismissible) event.preventDefault();
  };

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose?.(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="tw:fixed tw:inset-0 tw:z-[1100] tw:bg-black/50 tw:animate-fade-in" />
        <Dialog.Content
          onEscapeKeyDown={keepOpen}
          onInteractOutside={keepOpen}
          onOpenAutoFocus={(event) => {
            if (!focusDialog) return;
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          {...(!description && { 'aria-describedby': undefined })}
          className={cn('tw:fixed tw:top-1/2 tw:left-1/2 tw:z-[1100] tw:flex tw:max-h-[90dvh] tw:w-[calc(100%-2rem)] tw:-translate-x-1/2 tw:-translate-y-1/2 tw:flex-col tw:overflow-hidden tw:rounded-card tw:bg-white tw:text-ink tw:shadow-2xl tw:outline-none tw:animate-fade-in tw:dark:bg-surface-dark tw:dark:text-ink-dark', widths[size], className)}
        >
          <div className="tw:flex tw:items-center tw:justify-between tw:gap-3 tw:border-0 tw:border-b tw:border-solid tw:border-line tw:px-5 tw:py-3 tw:dark:border-line-dark">
            <Dialog.Title className="tw:m-0 tw:text-lg tw:font-semibold">{title}</Dialog.Title>
            {onClose && (
              <Dialog.Close aria-label="Fermer" className="tw:inline-flex tw:size-9 tw:shrink-0 tw:cursor-pointer tw:items-center tw:justify-center tw:rounded-full tw:border-0 tw:bg-transparent tw:p-0 tw:text-inherit tw:hover:bg-black/5 tw:dark:hover:bg-white/10">
                <Cross2Icon />
              </Dialog.Close>
            )}
          </div>
          <div className={cn('tw:min-h-0 tw:overflow-y-auto tw:px-5 tw:py-4', bodyClassName)}>
            {description && <Dialog.Description className="tw:mt-0">{description}</Dialog.Description>}
            {children}
          </div>
          {footer && (
            <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2 tw:border-0 tw:border-t tw:border-solid tw:border-line tw:px-5 tw:py-3 tw:dark:border-line-dark">
              {footer}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
