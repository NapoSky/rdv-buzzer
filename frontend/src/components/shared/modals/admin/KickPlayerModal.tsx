import React, { useState } from 'react';
import BaseModal from '../BaseModal';
import FilteredPlayerList from '../../FilteredPlayerList';
import PlayerListItem from '../../PlayerListItem';

const KickPlayerModal = ({ show, players, onKick, onClose }) => {
  const [pendingId, setPendingId] = useState<string | null>(null);

  return (
    <BaseModal show={show} title="Kicker un joueur" isOverlay={true} onClose={onClose}>
      <FilteredPlayerList
        players={players}
        className="kick-list" // Vous pouvez ajouter des classes spécifiques si nécessaire
        renderItem={(playerId, player) => (
          <PlayerListItem
            key={playerId}
            playerId={playerId}
            player={player}
            // Pas d'info additionnelle nécessaire ici par défaut
          >
            {/* Utiliser flexbox pour aligner le bouton à droite */}
            <div className="d-flex align-items-center ms-auto">
              {pendingId === playerId ? (
                <>
                  <button
                    className="btn btn-danger btn-sm me-2"
                    onClick={() => {
                      setPendingId(null);
                      onKick(playerId);
                    }}
                  >
                    Confirmer
                  </button>
                  {/* À la place de "Kick" : un double appui annule au lieu d'expulser */}
                  <button className="btn btn-secondary btn-sm" onClick={() => setPendingId(null)}>
                    Annuler
                  </button>
                </>
              ) : (
                <button className="btn btn-danger btn-sm" onClick={() => setPendingId(playerId)}>
                  Kick
                </button>
              )}
            </div>
          </PlayerListItem>
        )}
      />
    </BaseModal>
  );
};

export default KickPlayerModal;