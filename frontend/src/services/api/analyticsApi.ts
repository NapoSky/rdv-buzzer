import { authHeaders } from '../adminSession';

const BASE_URL = import.meta.env.VITE_BACKEND_URL;

/**
 * Service API pour les analytics de salle
 * Toutes les requêtes sont protégées (admin uniquement)
 */

const getAuthHeaders = () => {
  return {
    ...authHeaders(),
    'Content-Type': 'application/json'
  };
};

/**
 * Récupère toutes les analytics d'une salle (combiné)
 */
export const getFullAnalytics = async (roomCode) => {
  const response = await fetch(`${BASE_URL}/api/admin/rooms/${roomCode}/analytics`, {
    method: 'GET',
    headers: getAuthHeaders()
  });

  if (!response.ok) {
    throw new Error('Erreur lors de la récupération des analytics');
  }

  return response.json();
};
