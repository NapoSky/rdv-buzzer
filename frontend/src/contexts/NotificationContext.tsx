import React, { createContext, useContext, useRef } from 'react';
import { toast, type Id, type ToastOptions } from 'react-toastify';
import { ThemeContext } from './ThemeContext';
import { cn } from '../components/ui/cn';

type NotificationType = 'success' | 'error' | 'info' | 'warning';
type Notify = (message: string, options?: ToastOptions) => Id | null;

const NotificationContext = createContext<{
  showNotification: (type: NotificationType, message: string, options?: ToastOptions) => Id | null;
  success: Notify;
  error: Notify;
  info: Notify;
  warning: Notify;
} | undefined>(undefined);

// `!` : ReactToastify.css est chargé après les utilitaires
const toastClass = cn(
  'tw:mx-auto! tw:mt-0! tw:mb-4! tw:w-[90%]! tw:max-w-[90%]! tw:p-3! tw:md:mb-0! tw:md:w-auto! tw:md:max-w-[400px]! tw:md:p-4!',
  'tw:rounded-xl! tw:border! tw:border-solid! tw:border-[rgba(0,0,0,0.08)]! tw:bg-[rgba(250,250,250,0.85)]! tw:text-[#1c1c1e]! tw:shadow-[0_8px_32px_rgba(0,0,0,0.1)]! tw:backdrop-blur-[10px]!',
  'tw:font-[Inter,system-ui,sans-serif]! tw:text-[0.9rem]! tw:font-medium! tw:break-words! tw:md:text-[0.95rem]!',
  'tw:dark:border-[rgba(255,255,255,0.08)]! tw:dark:bg-(--toast-dark)! tw:dark:text-white! tw:dark:shadow-[0_8px_32px_rgba(0,0,0,0.4)]!',
);

const toastIconClass = 'tw:mr-2 tw:flex tw:size-5 tw:items-center tw:justify-center tw:rounded-full tw:text-[0.8rem] tw:font-bold tw:md:mr-3 tw:md:size-6 tw:md:text-[0.9rem]';

const toastIcons: Record<NotificationType, { symbol: string; className: string }> = {
  success: { symbol: '✓', className: 'tw:bg-[rgba(52,211,153,0.15)] tw:text-[#34D399] tw:dark:bg-[rgba(52,211,153,0.2)]' },
  error: { symbol: '×', className: 'tw:bg-[rgba(244,63,94,0.15)] tw:text-[#F43F5E] tw:dark:bg-[rgba(244,63,94,0.2)]' },
  info: { symbol: 'i', className: 'tw:bg-[rgba(59,130,246,0.15)] tw:text-[#3B82F6] tw:dark:bg-[rgba(59,130,246,0.2)]' },
  warning: { symbol: '!', className: 'tw:bg-[rgba(245,158,11,0.15)] tw:text-[#F59E0B] tw:dark:bg-[rgba(245,158,11,0.2)]' },
};

export function NotificationProvider({ children }: React.PropsWithChildren) {
  const { isDarkMode } = useContext(ThemeContext);
  
  // Référence pour suivre les notifications récentes
  const recentNotificationsRef = useRef<Record<string, number>>({});
  
  // Méthodes de notification avec style moderne 2025 et dédoublonnage
  const showNotification = (type: NotificationType, message: string, overrides?: ToastOptions) => {
    // Vérifier si une notification identique a été envoyée récemment
    const notificationKey = `${type}-${message}`;
    const now = Date.now();
    const lastShown = recentNotificationsRef.current[notificationKey];
    
    // Ne pas montrer la notification si une identique a été envoyée il y a moins de 1000ms
    if (lastShown && (now - lastShown < 1000)) {
      console.log(`Notification ignorée (doublon): ${type} - ${message}`);
      return null;
    }
    
    // Enregistrer cette notification
    recentNotificationsRef.current[notificationKey] = now;
    
    // Nettoyer les anciennes entrées toutes les 10 secondes pour éviter une accumulation infinie
    if (Object.keys(recentNotificationsRef.current).length > 50) {
      const threshold = now - 10000;
      const newEntries = {};
      Object.entries(recentNotificationsRef.current).forEach(([key, timestamp]) => {
        if (timestamp > threshold) {
          newEntries[key] = timestamp;
        }
      });
      recentNotificationsRef.current = newEntries;
    }
    
    // Configuration commune pour toutes les notifications
    const options: ToastOptions = {
      position: window.innerWidth < 768 ? "bottom-center" : "bottom-right", 
      // Sur l'écran joueur elles s'affichent une par une : un minuteur court limite le retard de la pile
      autoClose: window.location.pathname === '/client' ? 2200 : 4000,
      hideProgressBar: true, 
      closeOnClick: true,
      pauseOnHover: true,
      draggable: true,
      theme: isDarkMode ? "dark" : "light",
      className: toastClass,
      icon: ({ type }) => {
        const { symbol, className } = toastIcons[type as NotificationType];
        return (
          <div className={cn(toastIconClass, className)}>
            {symbol}
          </div>
        );
      },
      // Utiliser le message comme ID stable pour le même contenu
      toastId: notificationKey,
    };
    
    // Utilise les méthodes existantes de react-toastify avec un ID stable basé sur le contenu
    return toast[type](message, { ...options, ...overrides });
  };

  // Fonctions d'aide
  const success: Notify = (message, options) => showNotification('success', message, options);
  const error: Notify = (message, options) => showNotification('error', message, options);
  const info: Notify = (message, options) => showNotification('info', message, options);
  const warning: Notify = (message, options) => showNotification('warning', message, options);

  return (
    <NotificationContext.Provider value={{ 
      showNotification, success, error, info, warning
    }}>
      {children}
    </NotificationContext.Provider>
  );
}

export const useNotification = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error("useNotification doit être utilisé à l'intérieur d'un NotificationProvider");
  }
  return context;
};