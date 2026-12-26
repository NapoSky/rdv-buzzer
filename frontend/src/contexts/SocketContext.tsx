// src/contexts/SocketContext.js
import React, { createContext, useContext, useEffect, useState, useCallback, useEffectEvent } from 'react';
import { initializeSocket, type getSocket } from '../services/socket/socketService';

const SocketContext = createContext<{
  socket: ReturnType<typeof getSocket>;
  isConnected: boolean;
  socketError: string | null;
  forceReconnect: () => void;
} | null>(null);

export const SocketProvider = ({ children }: React.PropsWithChildren) => {
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [socketError, setSocketError] = useState(null);
  const [disconnectionTime, setDisconnectionTime] = useState(null);
  const [lastPongTime, setLastPongTime] = useState(Date.now());

  // ===== EFFECT EVENTS - Handlers qui lisent les states sans créer de dépendances =====
  const onConnect = useEffectEvent(() => {
    //console.log('SocketContext: connecté', socket?.id);
    setIsConnected(true);
    setSocketError(null);

    try {
      localStorage.setItem('socket_connected', 'true');
    } catch (error) {
      console.warn('SocketContext: Impossible d\'accéder au localStorage:', error);
    }
    
    if (disconnectionTime) {
      const downtime = (Date.now() - disconnectionTime) / 1000;
      if (downtime > 10) {
        console.log(`Reconnecté après ${downtime.toFixed(1)}s de déconnexion`);
      }
      setDisconnectionTime(null);
    }
    
    document.dispatchEvent(new CustomEvent('socket:reconnected', {
      detail: { downtime: disconnectionTime ? (Date.now() - disconnectionTime) / 1000 : 0 }
    }));
  });

  const onDisconnect = useEffectEvent((reason) => {
    console.log('SocketContext: déconnecté', reason);
    setDisconnectionTime(Date.now());
    setIsConnected(false);
    
    try {
      localStorage.setItem('socket_connected', 'false');
    } catch (error) {
      console.warn('SocketContext: Impossible d\'accéder au localStorage:', error);
    }
  });

  const onReconnect = useEffectEvent((attempt) => {
    console.log('SocketContext: reconnecté après', attempt, 'tentatives');
    setIsConnected(true);
  });

  const onReconnectAttempt = useEffectEvent((attempt) => {
    console.log('SocketContext: tentative de reconnexion', attempt);
  });

  const onConnectError = useEffectEvent((err) => {
    console.error('SocketContext: erreur de connexion', err);
    setSocketError(err.message || 'Erreur de connexion au serveur');
    setTimeout(() => setSocketError(null), 5000);
  });

  const onReconnectFailed = useEffectEvent(() => {
    console.error('SocketContext: échec des tentatives de reconnexion');
    setSocketError('Impossible de se reconnecter au serveur après plusieurs tentatives.');
  });

  const onPingCheck = useEffectEvent(() => {
    if (isConnected && socket?.connected) {
      socket.emit('ping', { clientTime: Date.now() }, (response) => {
        if (response) {
          setLastPongTime(Date.now());
        }
      });
      
      const timeSinceLastPong = Date.now() - lastPongTime;
      if (timeSinceLastPong > 60000) {
        console.warn('SocketContext: connexion suspecte, pas de pong depuis', 
                   (timeSinceLastPong/1000).toFixed(1), 'secondes');
        
        socket.emit('ping', { clientTime: Date.now() }, (response) => {
          if (!response) {
            console.log('Reconnexion nécessaire après échec du ping de vérification');
            socket.disconnect().connect();
          } else {
            console.log('La connexion fonctionne malgré le délai long');
            setLastPongTime(Date.now());
          }
        });
      }
    }
  });

  useEffect(() => {
    const socket = initializeSocket();
    setSocket(socket);
    setIsConnected(socket.connected);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.io.on('reconnect', onReconnect);
    socket.io.on('reconnect_attempt', onReconnectAttempt);
    socket.io.on('reconnect_failed', onReconnectFailed);

    const recoverWhenVisible = () => {
      if (document.visibilityState === 'visible' && !socket.connected) socket.connect();
    };
    window.addEventListener('online', recoverWhenVisible);
    document.addEventListener('visibilitychange', recoverWhenVisible);
    const pingInterval = setInterval(onPingCheck, 10000);
    return () => {
      clearInterval(pingInterval);
      window.removeEventListener('online', recoverWhenVisible);
      document.removeEventListener('visibilitychange', recoverWhenVisible);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.io.off('reconnect', onReconnect);
      socket.io.off('reconnect_attempt', onReconnectAttempt);
      socket.io.off('reconnect_failed', onReconnectFailed);
    };
  }, []);

  const forceReconnect = useCallback(() => {
    if (socket) {
      console.log('SocketContext: tentative de reconnexion forcée');
      socket.disconnect().connect();
    }
  }, [socket]);

  return (
    <SocketContext.Provider value={{ socket, isConnected, socketError, forceReconnect }}>
      {children}
    </SocketContext.Provider>
  );
};

export { SocketContext };