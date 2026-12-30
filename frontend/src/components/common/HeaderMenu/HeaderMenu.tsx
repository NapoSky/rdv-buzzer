// src/components/HeaderMenu.js
import React, { useState, useContext, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { AdminAuthContext } from '../../../contexts/AdminAuthContext';
import { ThemeContext } from '../../../contexts/ThemeContext';
import { brand, brandAssets } from '../../../config/brand';
import { cn } from '../../ui/cn';

const barClass = 'tw:after:absolute tw:after:bottom-0 tw:after:left-0 tw:after:h-0.5 tw:after:w-0 tw:after:transition-[width] tw:after:duration-300 tw:hover:after:w-full';
const navLinkClass = `tw:relative tw:inline-flex tw:h-full tw:items-center tw:py-2 tw:font-medium tw:no-underline ${barClass}`;
const navItemClass = `${navLinkClass} tw:text-inherit tw:after:bg-brand`;
const menuItemClass = 'tw:my-1 tw:block tw:w-full tw:cursor-pointer tw:rounded-lg tw:px-4 tw:py-3';
const menuLinkClass = `${menuItemClass} tw:text-inherit tw:no-underline`;
const menuButtonClass = `${menuItemClass} tw:border-0 tw:bg-transparent tw:text-left tw:text-inherit`;

function HeaderMenu({ activeRoomCode }: { activeRoomCode: string | null; adminAuthenticated?: boolean }) {
  const { isAdminAuthenticated, setIsAdminAuthenticated, setAdminRole } = useContext(AdminAuthContext);
  const { isDarkMode, toggleDarkMode } = useContext(ThemeContext); // Utiliser toggleDarkMode au lieu de setIsDarkMode
  const navigate = useNavigate();
  const location = useLocation();
  const [storedRoomCode, setStoredRoomCode] = useState('');
  const [storedPseudo, setStoredPseudo] = useState('');
  const [isHeaderVisible, setIsHeaderVisible] = useState(false);

  // Détecter si on est en mode spectateur
  const isSpectatorMode = location.pathname.startsWith('/spectator');

  useEffect(() => {
    const roomCode = localStorage.getItem('roomCode');
    const pseudo = localStorage.getItem('pseudo');
    if (roomCode && pseudo) {
      setStoredRoomCode(roomCode);
      setStoredPseudo(pseudo);
    }
  }, []);

  // Écouter les événements de toggle du header depuis SpectatorView
  useEffect(() => {
    const handleToggleHeader = () => {
      setIsHeaderVisible(prev => !prev);
    };

    window.addEventListener('toggleSpectatorHeader', handleToggleHeader);
    return () => window.removeEventListener('toggleSpectatorHeader', handleToggleHeader);
  }, []);

  const handleAdminLogout = () => {
    localStorage.removeItem('localAdminAuthenticated');
    localStorage.removeItem('adminRole');
    setAdminRole(null);
    setIsAdminAuthenticated(false);
    navigate('/');
  };

  return (
    // `modern-header` est le crochet de la coque des écrans de jeu (styles/base.css)
    <header className={cn(
      'modern-header tw:z-[1000] tw:bg-white/80 tw:pt-[max(1rem,env(safe-area-inset-top))] tw:pr-[env(safe-area-inset-right)] tw:pb-4 tw:pl-[env(safe-area-inset-left)] tw:shadow-[0_4px_30px_rgb(0_0_0/0.03)] tw:backdrop-blur-[10px] tw:transition-all tw:duration-300 tw:dark:bg-[rgb(20_30_48/0.8)] tw:dark:shadow-[0_4px_30px_rgb(0_0_0/0.2)]',
      // Téléphone couché : le header rend de la hauteur au jeu
      'tw:[@media(max-height:500px)]:pt-[max(0.25rem,env(safe-area-inset-top))] tw:[@media(max-height:500px)]:pb-1',
      isSpectatorMode && !isHeaderVisible
        ? 'retracted tw:pointer-events-none tw:fixed tw:-top-full tw:opacity-0'
        : 'tw:sticky tw:top-0',
    )}>
      {/* La navigation complète (admin avec « Ma salle ») ne tient qu'à partir de 1200px */}
      <div className="tw:mx-auto tw:flex tw:w-full tw:max-w-[1200px] tw:items-center tw:justify-between tw:px-4 tw:min-[480px]:px-5 tw:min-[1200px]:justify-start tw:min-[1200px]:px-2">
        {/* Groupe logo + navigation principale */}
        <div className="tw:flex tw:shrink-0 tw:items-center tw:gap-3 tw:min-[1200px]:gap-6">
          <Link className="tw:flex tw:items-center tw:gap-2 tw:text-xl tw:font-semibold tw:text-inherit tw:no-underline" to="/">
            <img className="tw:size-10 tw:object-contain" src={brandAssets.logo} alt="" />
            <span>{brand.name}</span>
          </Link>

          <nav className="tw:hidden tw:h-10 tw:items-center tw:gap-6 tw:min-[1200px]:flex">
            <Link className={navItemClass} to="/">Accueil</Link>
            {storedRoomCode && storedPseudo && (
              <Link className={navItemClass} to={`/client?roomCode=${encodeURIComponent(storedRoomCode)}&pseudo=${encodeURIComponent(storedPseudo)}`}>
                Ma salle
              </Link>
            )}
            <Link className={navItemClass} to="/classement">Classement</Link>
            <Link className={navItemClass} to="/changelog">Nouveautés✨</Link>
            {isAdminAuthenticated && (
              <>
                <Link className={navItemClass} to="/admin-panel">Admin Panel</Link>
                <button className={`${navLinkClass} tw:cursor-pointer tw:border-0 tw:bg-transparent tw:px-0 tw:text-danger tw:after:bg-danger`} onClick={handleAdminLogout}>
                  Me déconnecter
                </button>
              </>
            )}
          </nav>
        </div>

        {/* Actions (theme toggle + logout) */}
        <div className="tw:ml-auto tw:hidden tw:shrink-0 tw:items-center tw:min-[1200px]:flex">
          <div className="tw:group tw:flex tw:items-center tw:gap-1.5 tw:whitespace-nowrap tw:px-3 tw:py-2 tw:print:hidden">
            <span className="tw:text-[0.95rem] tw:font-medium tw:leading-none tw:after:ml-0.5 tw:after:inline-block tw:after:transition-transform tw:after:duration-300 tw:after:content-['→'] tw:group-hover:after:translate-x-1">
              {isDarkMode ? 'Mode clair' : 'Mode sombre'}
            </span>
            <button 
              className="tw:inline-flex tw:cursor-pointer tw:items-center tw:border-0 tw:bg-transparent tw:p-0" 
              onClick={toggleDarkMode} // Utiliser toggleDarkMode à la place
              aria-label="Toggle theme"
            >
              <span className="tw:inline-block tw:align-middle tw:text-base tw:leading-none">{isDarkMode ? '☀️' : '🌙'}</span>
            </button>
          </div>
        </div>

        {/* Menu mobile */}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button className="tw:ml-auto tw:block tw:cursor-pointer tw:border-0 tw:bg-transparent tw:p-2 tw:text-black tw:min-[1200px]:hidden tw:dark:text-white/90" aria-label="Menu">
              <span className="tw:relative tw:block tw:h-0.5 tw:w-6 tw:bg-current tw:before:absolute tw:before:-top-1.5 tw:before:left-1/2 tw:before:h-0.5 tw:before:w-full tw:before:bg-current tw:after:absolute tw:after:-bottom-1.5 tw:after:left-1/2 tw:after:h-0.5 tw:after:w-full tw:after:bg-current"></span>
            </button>
          </DropdownMenu.Trigger>

          <DropdownMenu.Portal>
            <DropdownMenu.Content className="tw:z-[1000] tw:max-h-(--radix-dropdown-menu-content-available-height) tw:min-w-[220px] tw:overflow-y-auto tw:animate-menu-in tw:rounded-xl tw:bg-white/80 tw:p-2 tw:shadow-[0_10px_30px_rgb(0_0_0/0.1)] tw:backdrop-blur-[10px] tw:dark:bg-[rgb(30_41_65/0.8)]" sideOffset={5}>
              {/* `asChild` : le lien ou le bouton est l'entrée elle-même, toute la ligne réagit et le menu se ferme */}
              <DropdownMenu.Item asChild>
                <Link className={menuLinkClass} to="/">Accueil</Link>
              </DropdownMenu.Item>

              {storedRoomCode && storedPseudo && (
                <DropdownMenu.Item asChild>
                  <Link className={menuLinkClass} to={`/client?roomCode=${encodeURIComponent(storedRoomCode)}&pseudo=${encodeURIComponent(storedPseudo)}`}>
                    Ma salle
                  </Link>
                </DropdownMenu.Item>
              )}

              <DropdownMenu.Item asChild>
                <Link className={menuLinkClass} to="/classement">Classement</Link>
              </DropdownMenu.Item>

              <DropdownMenu.Item asChild>
                <Link className={menuLinkClass} to="/changelog">Nouveautés✨</Link>
              </DropdownMenu.Item>

              {isAdminAuthenticated && (
                <DropdownMenu.Item asChild>
                  <Link className={menuLinkClass} to="/admin-panel">Admin Panel</Link>
                </DropdownMenu.Item>
              )}
              {isAdminAuthenticated && (
                <DropdownMenu.Item asChild>
                  <button className={menuButtonClass} onClick={handleAdminLogout}>Me déconnecter</button>
                </DropdownMenu.Item>
              )}

              <DropdownMenu.Separator className="tw:my-2 tw:h-px tw:bg-black/10 tw:dark:bg-white/10" />

              <DropdownMenu.Item asChild>
                <button className={menuButtonClass} onClick={toggleDarkMode}> {/* Utiliser toggleDarkMode à la place */}
                  {isDarkMode ? 'Mode clair ☀️' : 'Mode sombre 🌙'}
                </button>
              </DropdownMenu.Item>

            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </header>
  );
}

export default HeaderMenu;