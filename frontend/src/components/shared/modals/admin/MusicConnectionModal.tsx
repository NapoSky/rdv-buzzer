import React from 'react';
import Button from '../../../ui/Button';
import Modal from '../../../ui/Modal';
import { cn } from '../../../ui/cn';
import type { MusicProvider } from '../../../../services/music/providers';
import type { Track } from '../../../../types/game';

// La fenêtre doit tenir sur une tablette sans défiler : boutons d'une seule ligne, textes resserrés
const action = 'tw:min-h-11 tw:px-3! tw:py-1.5! tw:max-md:px-2!';
const hint = 'tw:text-sm tw:leading-snug tw:text-ink-soft tw:dark:text-ink-soft-dark';
const sectionTitle = 'tw:m-0 tw:text-base tw:font-medium';
const notice = 'tw:rounded-lg tw:border tw:border-solid tw:px-4 tw:py-2';// Le focus reste hors des boutons (pas d'anneau sur la croix, pas d'action sur Entrée).
// Différé : le menu musique rend le focus à son bouton en se fermant.
const focusOnMount = (element: HTMLDivElement | null) => {
  if (element) setTimeout(() => element.focus());
};

const MusicConnectionModal = ({
  provider,
  show,
  connected,
  user,
  hasDevices,
  onConnect,
  onChangeAccount,
  onDisconnect,
  onClose,
  foundTitle, // Nouvelle prop
  foundArtist, // Nouvelle prop
  onForceShowTitle, // Nouvelle prop
  onForceShowArtist, // Nouvelle prop
  onForceHideTitle, // Nouvelle prop
  onForceHideArtist, // Nouvelle prop
  currentTrackInfo // Nouvelle prop
}: {
  provider: MusicProvider;
  show: boolean;
  connected: boolean;
  user?: { name?: string; id?: string };
  hasDevices?: boolean;
  onConnect: () => void;
  onChangeAccount: () => void;
  onDisconnect: () => void;
  onClose: () => void;
  foundTitle: boolean;
  foundArtist: boolean;
  onForceShowTitle: () => void;
  onForceShowArtist: () => void;
  onForceHideTitle: () => void;
  onForceHideArtist: () => void;
  currentTrackInfo: Track | null;
}) => {
  const icon = <i className={`${provider.iconClass} tw:mr-2`}></i>;

  return (
    <Modal
      open={show}
      title={<>{icon}{provider.name} {connected ? 'connecté' : 'non connecté'}</>}
      onClose={onClose}
      dismissible={false}
      className="tw:z-[1100]!"
      footer={(
        <div className="tw:flex tw:w-full tw:flex-wrap tw:justify-between tw:gap-2">
          {!connected ? (
            <Button variant="success" className={action} onClick={onConnect}>
              {icon}Connecter {provider.name}
            </Button>
          ) : (
            <>
              <Button variant="ghost" className={cn(action, 'tw:text-info!')} onClick={onChangeAccount}>
                Changer de compte
              </Button>
              <Button variant="ghost" className={cn(action, 'tw:text-danger!')} onClick={onDisconnect}>
                Déconnecter
              </Button>
            </>
          )}
          <Button variant="secondary" className={action} onClick={onClose}>
            Fermer
          </Button>
        </div>
      )}
    >
      {connected ? (
        <div ref={focusOnMount} tabIndex={-1} className="tw:-my-2 tw:outline-none">
          <div className={cn(notice, 'tw:mb-2 tw:border-success/30 tw:bg-success/15')}>
            <strong>{provider.name} connecté</strong>
            {user && (
              <div className="tw:mt-1">
                <small>Utilisateur : {user.name || user.id || 'Inconnu'}</small>
              </div>
            )}
            <div className="tw:mt-1">
              <small>Appareils disponibles : {hasDevices ? 'Oui' : 'Non'}</small>
            </div>
          </div>
          <p className={cn(hint, 'tw:mt-0 tw:mb-2')}>La lecture sera automatiquement mise en pause lorsqu'un joueur buzze.</p>
          {/* Section pour forcer l'affichage/masquage */}
          <div className="tw:border-0 tw:border-t tw:border-solid tw:border-line tw:pt-2 tw:dark:border-line-dark">
            <h6 className={sectionTitle}>Forcer l'affichage côté joueurs :</h6>
            <div className="tw:mt-1 tw:flex tw:flex-wrap tw:gap-2">
              {foundTitle ? (
                <Button variant="ghost" className={cn(action, 'tw:text-muted! tw:dark:text-ink-soft-dark!')} onClick={onForceHideTitle}>
                  Masquer Titre
                </Button>
              ) : (
                <Button variant="ghost" className={cn(action, 'tw:text-warning-strong!')} onClick={onForceShowTitle}>
                  Afficher Titre
                </Button>
              )}
              {foundArtist ? (
                <Button variant="ghost" className={cn(action, 'tw:text-muted! tw:dark:text-ink-soft-dark!')} onClick={onForceHideArtist}>
                  Masquer Artiste
                </Button>
              ) : (
                <Button variant="ghost" className={cn(action, 'tw:text-warning-strong!')} onClick={onForceShowArtist}>
                  Afficher Artiste
                </Button>
              )}
            </div>
            <p className={cn(hint, 'tw:my-2')}>Permet de révéler ou cacher manuellement le titre ou l'artiste sur l'écran des joueurs.</p>
          </div>
          {/* NOUVEAU : Affichage des infos de playlist pour l'admin */}
          <div>
            <h6 className={cn(sectionTitle, 'tw:mb-1')}>Informations de lecture</h6>
            {/* Les infos de piste seront passées via les props depuis AdminRoomView */}
            {currentTrackInfo?.playlistInfo ? (
              <div>
                <div className="tw:wrap-anywhere">
                  📁 {currentTrackInfo.playlistInfo.name}
                </div>
                <div>
                  🎵 Piste {currentTrackInfo.playlistInfo.position} sur {currentTrackInfo.playlistInfo.total}
                  <div className="tw:my-1 tw:h-1.5 tw:overflow-hidden tw:rounded-full tw:bg-line tw:dark:bg-line-dark">
                    <div
                      className="tw:h-full tw:bg-success"
                      style={{
                        width: `${(currentTrackInfo.playlistInfo.position / currentTrackInfo.playlistInfo.total) * 100}%`
                      }}
                    ></div>
                  </div>
                  <small>{currentTrackInfo.playlistInfo.remaining} piste(s) restante(s)</small>
                </div>
              </div>
            ) : (
              <div>
                🎵 Lecture libre (pas de playlist)
              </div>
            )}
          </div>
        </div>
      ) : (
        <div ref={focusOnMount} tabIndex={-1} className={cn(notice, 'tw:border-muted/30 tw:bg-muted/15 tw:outline-none')}>
          <p className="tw:m-0">Connectez {provider.name} pour bénéficier de la mise en pause automatique lors des buzz.</p>
        </div>
      )}
    </Modal>
  );
};

export default MusicConnectionModal;
