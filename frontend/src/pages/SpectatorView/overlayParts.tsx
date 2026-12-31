import React from 'react';
import { brandAssets } from '../../config/brand';
import { cn } from '../../components/ui/cn';

// Commun aux écrans plein écran : buzz, verdict et décompte
export const overlayFrameClass = 'tw:fixed tw:inset-0 tw:flex tw:items-center tw:justify-center tw:overflow-hidden tw:text-center tw:text-white tw:[text-shadow:0_4px_16px_rgba(0,0,0,0.45)]';
export const overlayClass = cn(overlayFrameClass, 'tw:animate-buzz-flash');
export const overlayContentClass = 'tw:flex tw:max-w-full tw:flex-col tw:items-center tw:gap-[1.5vh] tw:px-[4vw]';
export const overlayTitleClass = 'tw:text-[clamp(2rem,8vh,6rem)] tw:font-black tw:tracking-[0.08em] tw:uppercase tw:animate-slam tw:spec-md:text-[clamp(1.5rem,min(8vh,7.5vw),6rem)]';
export const purpleOverlayBackground = 'tw:bg-[radial-gradient(circle_at_center,#a24bd1,#2d1456)]';

type MascotProps = {
  className: string;
  imageClass: string;
  // Une classe par anneau ; sans elle, l'anneau reste invisible
  rings?: [string, string];
};

export function Mascot({ className, imageClass, rings }: MascotProps) {
  return (
    <div className={cn('tw:relative tw:aspect-square', className)}>
      {[0, 1].map(ring => (
        <span key={ring} className={cn('tw:absolute tw:inset-[10%] tw:rounded-full tw:border-[6px] tw:border-solid tw:border-[rgba(255,255,255,0.7)] tw:opacity-0', rings?.[ring])} />
      ))}
      <img className={cn('tw:relative tw:size-full tw:object-contain', imageClass)} src={brandAssets.logo} alt="" />
    </div>
  );
}
