import React, { useState } from 'react';
import Button from '../../../ui/Button';
import Modal from '../../../ui/Modal';
import FilteredPlayerList from '../../FilteredPlayerList';
import PlayerListItem from '../../PlayerListItem';

const KickPlayerModal = ({ show, players, onKick, onClose }) => {
  const [pendingId, setPendingId] = useState<string | null>(null);

  return (
    <Modal
      open={show}
      title="Kicker un joueur"
      size="xl"
      dismissible={false}
      footer={<Button variant="secondary" onClick={onClose}>Fermer</Button>}
    >
      <FilteredPlayerList
        players={players}
        renderItem={(playerId, player) => (
          <PlayerListItem
            key={playerId}
            playerId={playerId}
            player={player}
            // Pas d'info additionnelle nécessaire ici par défaut
          >
            {/* Utiliser flexbox pour aligner le bouton à droite */}
            <div className="tw:ml-auto tw:flex tw:shrink-0 tw:items-center tw:gap-2">
              {pendingId === playerId ? (
                <>
                  <Button
                    variant="danger"
                    size="sm"
                    className="tw:min-h-11"
                    onClick={() => {
                      setPendingId(null);
                      onKick(playerId);
                    }}
                  >
                    Confirmer
                  </Button>
                  {/* À la place de "Kick" : un double appui annule au lieu d'expulser */}
                  <Button variant="secondary" size="sm" className="tw:min-h-11" onClick={() => setPendingId(null)}>
                    Annuler
                  </Button>
                </>
              ) : (
                <Button variant="danger" size="sm" className="tw:min-h-11 tw:min-w-16" onClick={() => setPendingId(playerId)}>
                  Kick
                </Button>
              )}
            </div>
          </PlayerListItem>
        )}
      />
    </Modal>
  );
};

export default KickPlayerModal;
