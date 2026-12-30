import { storage } from '../utils/storage';

const key = 'adminToken';

// Jeton `rôle.expiration.signature`. Le lire ici ne sert qu'à l'affichage : seul le serveur vérifie la signature.
export function adminToken() {
  const token = storage.getItem(key);
  return Number(token?.split('.')[1]) > Date.now() ? token : null;
}

export const adminRole = () => adminToken()?.split('.')[0] ?? null;

export const authHeaders = () => ({ Authorization: `Bearer ${adminToken()}` });

export const clearAdminToken = () => storage.removeItem(key);

/** Lève une erreur au message affichable si la connexion est refusée. */
export async function requestAdminToken(password: string) {
  const response = await fetch(`${import.meta.env.VITE_BACKEND_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  }).catch(() => { throw new Error('Serveur injoignable'); });
  const { token, error } = await response.json().catch(() => ({}));
  if (!response.ok || !token) throw new Error(error || 'Connexion impossible');
  storage.setItem(key, token);
}
