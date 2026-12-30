import React from 'react';
import { brandAssets } from '../../config/brand';
import { cn } from '../../components/ui/cn';

type VinylProps = {
  spinning?: boolean;
  // Taille, position et animation d'entrée dépendent de l'écran qui l'accueille
  className: string;
  /** Contenu de l'étiquette, à la place du logo. */
  children?: React.ReactNode;
};

function Vinyl({ spinning = true, className, children }: VinylProps) {
  const paused = !spinning && 'tw:[animation-play-state:paused]!';

  return (
    <div className={cn('tw:aspect-square', className)}>
      {/* Les deux quartiers de couleur rendent la rotation visible de loin */}
      <div className={cn('tw:absolute tw:inset-0 tw:rounded-full tw:[background:conic-gradient(#ffb020_0_40deg,transparent_0_180deg,#e83e8c_0_220deg,transparent_0),repeating-radial-gradient(circle,#141414_0_4px,#2e2e2e_4px_8px)] tw:shadow-[0_16px_40px_rgba(0,0,0,0.4)] tw:animate-vinyl-spin', paused)} />
      <div className="tw:absolute tw:inset-[18%] tw:flex tw:items-center tw:justify-center tw:rounded-full tw:bg-[#fff4d6]">
        {children ?? <img className={cn('tw:size-[86%] tw:object-contain tw:animate-vinyl-bob', paused)} src={brandAssets.logo} alt="" />}
      </div>
    </div>
  );
}

export default Vinyl;
