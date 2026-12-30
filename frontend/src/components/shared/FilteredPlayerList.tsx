import type { Player, Players } from '../../types/game';
import React from 'react';

// Sinon la modale donne le focus au premier champ, ce qui ouvre le clavier sur tablette
const focusOnMount = (element: HTMLUListElement | null) => element?.focus();

/**
 * Composant réutilisable pour afficher une liste de joueurs filtrée
 * @param {object} players - Objet contenant les joueurs
 * @param {function} renderItem - Fonction de rendu pour chaque joueur
 */
const FilteredPlayerList = ({ players, renderItem }: { players: Players; renderItem: (id: string, player: Player) => React.ReactNode }) => {
  return (
    <ul ref={focusOnMount} tabIndex={-1} className="tw:m-0 tw:list-none tw:rounded-lg tw:border tw:border-solid tw:border-line tw:p-0 tw:outline-none tw:dark:border-line-dark">
      {Object.entries(players)
        .filter(([playerId, player]) => !player.isAdmin)
        .map(([playerId, player]) => renderItem(playerId, player))}
    </ul>
  );
};

export default FilteredPlayerList;
