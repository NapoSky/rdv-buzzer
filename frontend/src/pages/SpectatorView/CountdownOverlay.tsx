import React from 'react';
import { cn } from '../../components/ui/cn';
import { Mascot, overlayClass, overlayContentClass, overlayTitleClass, purpleOverlayBackground } from './overlayParts';
import Vinyl from './Vinyl';

function CountdownOverlay({ count }: { count: number }) {
  return (
    <div className={cn(overlayClass, purpleOverlayBackground, 'tw:z-[10000] tw:[--fade-out-duration:1.2s]')}>
      <div className={overlayContentClass}>
        <Mascot className="tw:h-[24vh]" imageClass="tw:animate-mascot-countdown" rings={['tw:animate-ring-fast', 'tw:animate-ring-fast-late']} />
        <div className={overlayTitleClass}>Préparez-vous !</div>
        <Vinyl className="tw:relative tw:h-[46vh] tw:max-h-[48vh] tw:animate-vinyl-drop tw:spec-md:h-[min(46vh,75vw)]">
          <span className="tw:text-[22vh] tw:font-black tw:leading-none tw:text-[#2b1a10] tw:[text-shadow:none] tw:animate-slam" key={count}>{count}</span>
        </Vinyl>
      </div>
    </div>
  );
}

export default CountdownOverlay;
