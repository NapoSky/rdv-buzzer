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
      className="tw:flex tw:min-w-0 tw:items-center tw:justify-between tw:gap-2 tw:rounded-lg tw:border tw:border-solid tw:border-line tw:py-1.5 tw:pr-1.5 tw:pl-3 tw:dark:border-line-dark"
    >
      <span className="tw:min-w-0 tw:leading-tight tw:wrap-anywhere">
        {player.pseudo}
        {additionalInfo && <span className="tw:block tw:text-sm tw:text-ink-soft tw:dark:text-ink-soft-dark">{additionalInfo}</span>}
      </span>
      {children}
    </li>
  );
};

export default PlayerListItem;
