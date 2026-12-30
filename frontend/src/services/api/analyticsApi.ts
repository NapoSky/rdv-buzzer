// src/services/api/analyticsApi.js

const BASE_URL = import.meta.env.VITE_BACKEND_URL;
const APP_SECRET = import.meta.env.VITE_APP_SECRET;

/**
 * Service API pour les analytics de salle
 * Toutes les requêtes sont protégées (admin uniquement)
 */

const getAuthHeaders = () => {
  return {
    'Authorization': `Bearer ${APP_SECRET}`,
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
