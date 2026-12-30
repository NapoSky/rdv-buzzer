import React, { createContext, useState, useEffect } from 'react';
import { adminRole, clearAdminToken, requestAdminToken } from '../services/adminSession';

export const AdminAuthContext = createContext<{
  isAdminAuthenticated: boolean;
  login: (password: string) => Promise<void>;
  logout: () => void;
  isFullAdmin: () => boolean;
  isOperator: () => boolean;
} | undefined>(undefined);

export const AdminAuthProvider = ({ children }: React.PropsWithChildren) => {
  const [role, setRole] = useState(adminRole);

  useEffect(() => {
    // Connexion ou déconnexion dans un autre onglet
    const updateRole = () => setRole(adminRole());
    window.addEventListener('storage', updateRole);
    return () => window.removeEventListener('storage', updateRole);
  }, []);

  const login = async (password: string) => {
    await requestAdminToken(password);
    setRole(adminRole());
  };

  const logout = () => {
    clearAdminToken();
    setRole(null);
  };

  return (
    <AdminAuthContext.Provider value={{
      isAdminAuthenticated: role !== null,
      login,
      logout,
      isFullAdmin: () => role === 'admin_full',
      isOperator: () => role === 'admin_operator',
    }}>
      {children}
    </AdminAuthContext.Provider>
  );
};
