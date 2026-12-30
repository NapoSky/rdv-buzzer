import React from 'react';
import { cn } from '../../ui/cn';
const defaultAlbumArt = '/default-album-art.png'; // Assurez-vous que ce chemin est correct

const containerClass = 'tw:relative tw:box-border tw:mx-auto tw:my-4 tw:flex tw:min-h-[75px] tw:w-[90%] tw:max-w-[650px] tw:items-center tw:rounded-xl tw:border tw:border-solid tw:border-[rgba(0,0,0,0.05)] tw:bg-[linear-gradient(135deg,rgba(255,255,255,0.8),rgba(240,240,245,0.7))] tw:px-[18px] tw:py-3 tw:text-[#212529] tw:shadow-[0_2px_4px_rgba(0,0,0,0.05)] tw:[transition:all_0.3s_ease] tw:max-[769px]:min-h-[70px] tw:max-[769px]:w-[92%] tw:max-[769px]:px-[15px] tw:max-[769px]:py-2.5 tw:max-[481px]:my-3 tw:max-[481px]:min-h-[65px] tw:max-[481px]:w-[95%] tw:max-[481px]:rounded-lg tw:max-[481px]:px-3 tw:max-[481px]:py-2 tw:max-[321px]:min-h-[60px] tw:max-[321px]:px-2.5 tw:max-[321px]:py-1.5 tw:compact:my-1 tw:dark:border-white/12 tw:dark:bg-[#1b2740] tw:dark:bg-none tw:dark:text-ink-dark tw:dark:shadow-none';
const artworkContainerClass = 'tw:mr-[18px] tw:flex tw:size-[55px] tw:shrink-0 tw:items-center tw:justify-center tw:overflow-hidden tw:rounded-lg tw:max-[769px]:mr-[15px] tw:max-[769px]:size-[50px] tw:max-[481px]:mr-3 tw:max-[481px]:size-[45px] tw:max-[481px]:rounded tw:max-[321px]:mr-2.5 tw:max-[321px]:size-10';
const artworkClass = 'tw:block tw:size-full tw:rounded-lg tw:bg-[rgba(0,0,0,0.1)] tw:object-cover tw:align-middle tw:[transition:opacity_0.4s_ease,filter_0.4s_ease,transform_0.4s_ease] tw:max-[481px]:rounded';
const hiddenArtworkClass = 'tw:opacity-40 tw:[filter:grayscale(60%)_blur(1px)] tw:[transform:scale(0.95)]';
const visibleArtworkClass = 'tw:opacity-100 tw:[transform:scale(1)]';
const trackInfoClass = 'tw:flex tw:max-w-full tw:min-w-0 tw:grow tw:flex-col tw:justify-center tw:gap-0.5 tw:overflow-hidden';
const artistClass = 'tw:m-0 tw:max-w-full tw:truncate tw:text-[1rem] tw:font-semibold tw:max-[769px]:text-[0.95rem] tw:max-[481px]:text-[0.9rem] tw:max-[321px]:text-[0.85rem]';
const titleClass = 'tw:m-0 tw:max-w-full tw:truncate tw:text-[0.85rem] tw:opacity-75 tw:max-[769px]:text-[0.8rem] tw:max-[481px]:text-[0.75rem] tw:max-[321px]:text-[0.7rem] tw:dark:opacity-70';
const playlistBadgeClass = 'tw:absolute tw:top-[0.5px] tw:right-[0.5px] tw:z-10 tw:rounded-xl tw:border tw:border-solid tw:border-transparent tw:bg-[#1e7e34] tw:px-2 tw:py-1 tw:text-[0.75rem] tw:font-semibold tw:whitespace-nowrap tw:text-white tw:shadow-[0_2px_4px_rgba(40,167,69,0.15)] tw:max-[769px]:-top-px tw:max-[769px]:-right-px tw:max-[769px]:px-1.5 tw:max-[769px]:py-[3px] tw:max-[769px]:text-[0.7rem] tw:max-[481px]:-top-[0.5px] tw:max-[481px]:-right-[0.5px] tw:max-[481px]:rounded-[10px] tw:max-[481px]:px-[5px] tw:max-[481px]:py-0.5 tw:max-[481px]:text-[0.65rem] tw:max-[321px]:-top-1 tw:max-[321px]:-right-1 tw:max-[321px]:px-1 tw:max-[321px]:text-[0.6rem] tw:dark:bg-[#232e46] tw:dark:text-[#8b8b94] tw:dark:shadow-none';

const MusicTrackDisplay = ({ trackInfo, roomType = 'Standard', foundArtist = false, foundTitle = false, isVisible = true, lyricsHint = undefined as string | undefined }) => {

  // Si le composant ne doit pas être visible, ne rien rendre
  if (!isVisible) {
    return null;
  }

  const hasPlaylistInfo = trackInfo?.playlistInfo && trackInfo.playlistInfo.total > 0;
  const playlistBadge = hasPlaylistInfo && (
    <div className={playlistBadgeClass}>
      🎵 {trackInfo.playlistInfo.position}/{trackInfo.playlistInfo.total}
    </div>
  );
  // La ligne du haut s'arrête avant le badge, posé par-dessus le coin
  const firstLineClass = cn(artistClass, hasPlaylistInfo && 'tw:mr-20 tw:max-[481px]:mr-[4.25rem]');

  // « Finis les paroles » : on devine une phrase, le titre et l'artiste ne manquent à personne
  if (lyricsHint) {
    return (
      <div className={containerClass}>
        {playlistBadge}
        <div className={cn(artworkContainerClass, 'tw:text-[2rem]')} aria-hidden="true">🎤</div>
        <div className={trackInfoClass}>
          <p className={firstLineClass}>Finis les paroles</p>
          <p className={titleClass}>{lyricsHint}</p>
        </div>
      </div>
    );
  }

  // Si aucune information de piste n'est disponible, afficher un état vide ou des placeholders
  if (!trackInfo) {
    return (
      <div className={containerClass}>
        <div className={artworkContainerClass}>
          <img
            src={defaultAlbumArt}
            alt="Jaquette par défaut"
            className={cn(artworkClass, hiddenArtworkClass)} // Toujours cachée si pas de trackInfo
          />
        </div>
        <div className={trackInfoClass}>
          <p className={artistClass}>Artiste manquant 😏</p> {/* Fix à l'arrache, ne doit pas être ça au premier catch */}
          <p className={titleClass}>En attente de la prochaine piste...</p> {/* Fix à l'arrache, ne doit pas être ça au premier catch */}
        </div>
      </div>
    );
  }

  // --- Logique d'affichage conditionnel ---

  let showArtist = false;
  let showTitle = false;
  let showArtwork = false;

  if (roomType === 'Standard') {
    // En mode Standard, on révèle tout dès que l'un ou l'autre est trouvé
    if (foundArtist || foundTitle) {
      showArtist = true;
      showTitle = true;
      showArtwork = true;
    }
  } else if (roomType === 'Titre/Artiste') {
    // En mode Titre/Artiste, on révèle indépendamment
    if (foundArtist) {
      showArtist = true;
    }
    if (foundTitle) {
      showTitle = true;
    }
    // La jaquette n'est révélée que si les deux sont trouvés
    if (foundArtist && foundTitle) {
      showArtwork = true;
    }
  }

  // Déterminer les valeurs à afficher
  const displayArtist = showArtist ? trackInfo.artist : 'Artiste manquant';
  const displayTitle = showTitle ? trackInfo.title : 'Titre manquant';
  const artworkUrl = showArtwork && trackInfo.artworkUrl ? trackInfo.artworkUrl : defaultAlbumArt;

  return (
    <div className={containerClass}>
      {/* Badge en coin supérieur droit */}
      {playlistBadge}
      <div className={artworkContainerClass}>
        <img
          src={artworkUrl}
          alt={showArtwork ? `Jaquette de ${trackInfo.title}` : "Jaquette cachée"}
          className={cn(artworkClass, showArtwork ? visibleArtworkClass : hiddenArtworkClass)}
          // Fallback si l'URL de l'artwork est invalide ou ne charge pas
          onError={(e) => { if ((e.target as HTMLImageElement).src !== defaultAlbumArt) (e.target as HTMLImageElement).src = defaultAlbumArt; }}
        />
      </div>
      <div className={trackInfoClass}>
        {/* La ligne de l'artiste s'arrête avant le badge, posé par-dessus le coin */}
        <p className={firstLineClass}>{displayArtist}</p>
        <p className={titleClass}>{displayTitle}</p>
      </div>
    </div>
  );
};

export default MusicTrackDisplay;