import React from 'react';
import { brandAssets } from '../../config/brand';
import './BuzzOverlay.css';
import './SpectatorMusicStage.css';

function CountdownOverlay({ count }: { count: number }) {
  return (
    <div className="buzz-overlay countdown">
      <div className="buzz-overlay-content">
        <div className="buzz-overlay-mascot">
          <span className="buzz-ring" />
          <span className="buzz-ring" />
          <img src={brandAssets.logo} alt="" />
        </div>
        <div className="buzz-overlay-title">Préparez-vous !</div>
        <div className="vinyl">
          <div className="vinyl-disc" />
          <div className="vinyl-label">
            <span className="countdown-digit" key={count}>{count}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default CountdownOverlay;
