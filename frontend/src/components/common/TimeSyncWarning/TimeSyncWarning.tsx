import React, { useEffect, useState } from 'react';
import { useServerTimeContext } from '../../../contexts/ServerTimeContext';
import { ExclamationTriangleIcon } from '@radix-ui/react-icons';

/**
 * Composant d'alerte pour les dérives temporelles importantes
 * Affiche un avertissement si l'horloge du client est significativement désynchronisée
 */
function TimeSyncWarning() {
  const { timeOffset, isSynced } = useServerTimeContext();
  const [showWarning, setShowWarning] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!isSynced) {
      setShowWarning(false);
      return;
    }

    // Afficher l'alerte si offset > 5 secondes
    const hasSignificantDrift = Math.abs(timeOffset) > 5000;
    
    if (hasSignificantDrift && !dismissed) {
      setShowWarning(true);
      console.warn('⚠️ [TimeSyncWarning] Dérive temporelle importante détectée:', {
        offsetMs: timeOffset,
        offsetSeconds: (timeOffset / 1000).toFixed(2)
      });
    } else if (!hasSignificantDrift) {
      setShowWarning(false);
      setDismissed(false); // Réinitialiser si la sync redevient bonne
    }
  }, [timeOffset, isSynced, dismissed]);

  if (!showWarning) {
    return null;
  }

  const offsetSeconds = (timeOffset / 1000).toFixed(2);
  const isAhead = timeOffset > 0;

  return (
    <div className="tw:fixed tw:top-[80px] tw:left-1/2 tw:z-[9999] tw:w-[90%] tw:max-w-[600px] tw:[transform:translateX(-50%)] tw:animate-[client-drift-in_0.3s_ease-out] tw:max-[769px]:top-[70px] tw:max-[769px]:w-[95%]">
      <div className="tw:relative tw:flex tw:items-start tw:gap-4 tw:rounded-xl tw:border-2 tw:border-solid tw:border-warning tw:bg-[linear-gradient(135deg,#fff3cd_0%,#ffeaa7_100%)] tw:px-5 tw:py-4 tw:shadow-[0_4px_12px_rgba(255,193,7,0.3)] tw:max-[769px]:gap-3 tw:max-[769px]:px-4 tw:max-[769px]:py-3.5 tw:dark:border-[#856404] tw:dark:bg-[linear-gradient(135deg,#3d3416_0%,#4a3e1a_100%)] tw:dark:shadow-[0_4px_12px_rgba(255,193,7,0.2)]">
        {/* `!` : un `.dark-mode svg` global repeindrait l'icône en blanc */}
        <ExclamationTriangleIcon className="tw:mt-0.5 tw:inline-block tw:size-6 tw:shrink-0 tw:align-middle tw:text-warning! tw:max-[769px]:size-5" />
        <div className="tw:flex-1">
          <div className="tw:mb-2 tw:text-[1rem] tw:font-semibold tw:text-[#856404] tw:max-[769px]:text-[0.9rem] tw:dark:text-warning">⏰ Horloge désynchronisée</div>
          <div className="tw:text-[0.9rem] tw:leading-normal tw:text-[#664d03] tw:max-[769px]:text-[0.85rem] tw:dark:text-[#e0d4a0]">
            Votre horloge système est {isAhead ? 'en avance' : 'en retard'} de{' '}
            <strong className="tw:font-bold tw:text-[#856404] tw:dark:text-warning">{Math.abs(Number(offsetSeconds))}s</strong>. Cela peut affecter la précision des buzzers.
            Nous compensons automatiquement cette différence.
          </div>
        </div>
        <button 
          type="button"
          className="tw:absolute tw:top-2 tw:right-2 tw:cursor-pointer tw:rounded tw:border-0 tw:bg-transparent tw:px-2 tw:py-1 tw:text-[1.25rem] tw:leading-none tw:text-[#856404] tw:transition tw:hover:scale-110 tw:hover:bg-[rgba(133,100,4,0.1)] tw:dark:text-warning tw:dark:hover:bg-[rgba(255,193,7,0.1)]"
          onClick={() => setDismissed(true)}
          aria-label="Fermer l'alerte"
        >
          ✕
        </button>
      </div>
    </div>
  );
}

export default TimeSyncWarning;
