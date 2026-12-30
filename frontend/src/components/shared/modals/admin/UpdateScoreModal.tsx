import React from 'react';
import Button from '../../../ui/Button';
import Modal from '../../../ui/Modal';
import { Input } from '../../../ui/Field';
import FilteredPlayerList from '../../FilteredPlayerList';
import PlayerListItem from '../../PlayerListItem';

const UpdateScoreModal = ({ show, players, scoreUpdates, onScoreChange, onUpdateScore, onClose }) => {
  return (
    <Modal
      open={show}
      title="Modifier un score"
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
            // Afficher le score actuel à côté du pseudo
            additionalInfo={`Score: ${player.score}`}
          >
            {/* Utiliser flexbox pour aligner l'input et le bouton */}
            <div className="tw:ml-auto tw:flex tw:shrink-0 tw:items-center tw:gap-2">
              <div className="tw:w-20">
                <Input
                  type="number"
                  placeholder="Score"
                  aria-label={`Nouveau score de ${player.pseudo}`}
                  value={scoreUpdates[playerId] ?? ''} // Utiliser ?? pour gérer null/undefined
                  onChange={(e) => onScoreChange(playerId, e.target.value)}
                />
              </div>
              <Button
                variant="success"
                size="sm"
                className="tw:min-h-11"
                onClick={() => onUpdateScore(playerId)}
                // Désactiver le bouton si aucune valeur n'est entrée ou si elle est identique au score actuel
                disabled={scoreUpdates[playerId] === undefined || scoreUpdates[playerId] === null || scoreUpdates[playerId] === '' || Number(scoreUpdates[playerId]) === player.score}
              >
                Ok
              </Button>
            </div>
          </PlayerListItem>
        )}
      />
    </Modal>
  );
};

export default UpdateScoreModal;
