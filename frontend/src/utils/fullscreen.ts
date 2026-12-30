let wanted = false;

export const exitFullscreen = () => {
  wanted = false;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
};

// Le navigateur n'accepte le plein écran qu'en réponse à un appui, et Safari sur iPhone ne le propose pas.
export const enterFullscreen = () => {
  if (!window.matchMedia('(pointer: coarse)').matches || document.fullscreenElement) return;
  wanted = true;
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
    .then(() => {
      // La demande aboutit en différé : le joueur a pu quitter la salle entre-temps.
      if (!wanted) return exitFullscreen();
      // Le verrou tombe avec le plein écran. TypeScript ne déclare plus lock(), absent de plusieurs navigateurs.
      const orientation = screen.orientation as ScreenOrientation & { lock?: (type: 'portrait') => Promise<void> };
      return orientation?.lock?.('portrait');
    })
    .catch(() => {});
};
