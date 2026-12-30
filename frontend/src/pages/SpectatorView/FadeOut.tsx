import React, { useState } from 'react';

// Garde le dernier écran affiché le temps de son fondu de sortie
function FadeOut({ children }: { children: React.ReactElement | null }) {
  const [last, setLast] = useState(children);
  if (children && children !== last) setLast(children);
  if (!last) return null;

  return (
    <div
      className={`tw:contents ${children ? '' : 'spectator-leaving'}`}
      onAnimationEnd={(e) => { if (e.animationName === 'overlayFadeOut') setLast(null); }}
    >
      {last}
    </div>
  );
}

export default FadeOut;
