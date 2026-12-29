import React from 'react';
import { createPortal } from 'react-dom';
import './MusicModal.css';
import type { MusicProvider } from '../../../../services/music/providers';
import type { Track } from '../../../../types/game';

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
  if (!show) return null;

  return createPortal(
    // Rendered in <body>: inside the admin container the modal is limited to its height and scrolls.
    <div className="modal show music-modal">
      <div className="modal-dialog modal-dialog-centered">
        <div className="modal-content">
          <div className="modal-header d-flex">
            <h5 className="modal-title">
              <i className={`${provider.iconClass} me-2`}></i>
              {provider.name} {connected ? 'connecté' : 'non connecté'}
            </h5>
            <button type="button" className="btn-close" onClick={onClose}></button>
          </div>
          <div className="modal-body">
            {connected ? (
              <div>
                <div className="alert alert-success">
                  <strong>{provider.name} connecté</strong>
                  {user && (
                    <div className="mt-2">
                      <small>Utilisateur : {user.name || user.id || 'Inconnu'}</small>
                    </div>
                  )}
                  <div className="mt-2">
                    <small>Appareils disponibles : {hasDevices ? 'Oui' : 'Non'}</small>
                  </div>
                </div>
                <p className="text-muted small">La lecture sera automatiquement mise en pause lorsqu'un joueur buzze.</p>
                {/* Section pour forcer l'affichage/masquage */}
                <div className="mt-3 border-top pt-3">
                  <h6>Forcer l'affichage côté joueurs :</h6>
                  <div className="d-flex justify-content-start gap-2 mt-2">
                    {foundTitle ? (
                      <button className="btn btn-sm btn-outline-secondary" onClick={onForceHideTitle}>
                        Masquer Titre
                      </button>
                    ) : (
                      <button className="btn btn-sm btn-outline-warning" onClick={onForceShowTitle}>
                        Afficher Titre
                      </button>
                    )}
                    {foundArtist ? (
                      <button className="btn btn-sm btn-outline-secondary" onClick={onForceHideArtist}>
                        Masquer Artiste
                      </button>
                    ) : (
                      <button className="btn btn-sm btn-outline-warning" onClick={onForceShowArtist}>
                        Afficher Artiste
                      </button>
                    )}
                  </div>
                  <p className="text-muted small mt-2">Permet de révéler ou cacher manuellement le titre ou l'artiste sur l'écran des joueurs.</p>
                </div>
                {/* NOUVEAU : Affichage des infos de playlist pour l'admin */}
                <div className="spotify-playlist-info">
                  <h6>Informations de lecture</h6>
                  {/* Les infos de piste seront passées via les props depuis AdminRoomView */}
                  {currentTrackInfo?.playlistInfo ? (
                    <div className="playlist-details">
                      <div className="playlist-name">
                        📁 {currentTrackInfo.playlistInfo.name}
                      </div>
                      <div className="playlist-progress">
                        🎵 Piste {currentTrackInfo.playlistInfo.position} sur {currentTrackInfo.playlistInfo.total}
                        <div className="progress-bar">
                          <div 
                            className="progress-fill"
                            style={{ 
                              width: `${(currentTrackInfo.playlistInfo.position / currentTrackInfo.playlistInfo.total) * 100}%` 
                            }}
                          ></div>
                        </div>
                        <small>{currentTrackInfo.playlistInfo.remaining} piste(s) restante(s)</small>
                      </div>
                    </div>
                  ) : (
                    <div className="no-playlist">
                      🎵 Lecture libre (pas de playlist)
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="alert alert-secondary">
                <p>Connectez {provider.name} pour bénéficier de la mise en pause automatique lors des buzz.</p>
              </div>
            )}
          </div>
          <div className="modal-footer">
            {!connected ? (
              <button className="btn btn-success" onClick={onConnect}>
                <i className={`${provider.iconClass} me-2`}></i>Connecter {provider.name}
              </button>
            ) : (
              <>
                <button className="btn btn-outline-info" onClick={onChangeAccount}>
                  Changer de compte
                </button>
                <button className="btn btn-outline-danger" onClick={onDisconnect}>
                  Déconnecter
                </button>
              </>
            )}
            <button className="btn btn-secondary" onClick={onClose}>
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default MusicConnectionModal;