import React from 'react';

/**
 * Composant réutilisable pour afficher un élément de liste de joueur
 * @param {string} playerId - ID du joueur
 * @param {object} player - Données du joueur
 * @param {ReactNode} children - Contenu à afficher à droite de l'élément (boutons, inputs, etc.)
 * @param {string} additionalInfo - Information supplémentaire à afficher après le pseudo (ex: score)
 */
const PlayerListItem = ({ playerId, player, children, additionalInfo = null }) => {
  return (
    <li
      key={playerId}
      className="tw:flex tw:items-center tw:justify-between tw:gap-2 tw:border-0 tw:border-t tw:border-solid tw:border-line tw:px-4 tw:py-2 tw:first:border-t-0 tw:dark:border-line-dark"
    >
      <span className="tw:min-w-0 tw:wrap-anywhere">
        {player.pseudo}
        {additionalInfo && <> : {additionalInfo}</>}
      </span>
      {children}
    </li>
  );
};

export default PlayerListItem;
