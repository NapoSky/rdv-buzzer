import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export type AdminRole = 'admin_full' | 'admin_operator';

const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

// Lus à chaque appel : le mot de passe opérateur est optionnel, un rôle sans mot de passe n'existe pas
const passwords = (): [AdminRole, string | undefined][] => [
  ['admin_full', process.env.ADMIN_PASSWORD],
  ['admin_operator', process.env.OPERATOR_PASSWORD],
];

// Hachés pour comparer des longueurs égales, sans révéler celle du secret
const digest = (value: string) => createHash('sha256').update(value).digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

// Le mot de passe fait partie de la clé : le changer déconnecte les sessions de ce rôle
const sign = (payload: string, password: string) =>
  createHmac('sha256', `${process.env.APP_SECRET}\n${password}`).update(payload).digest('base64url');

/** Jeton `rôle.expiration.signature`, ou null si le mot de passe est faux. */
export function login(password: unknown): string | null {
  if (typeof password !== 'string') return null;
  const [role] = passwords().find(([, expected]) => expected && same(password, expected)) ?? [];
  if (!role) return null;
  const payload = `${role}.${Date.now() + SESSION_MS}`;
  return `${payload}.${sign(payload, password)}`;
}

export function verifyToken(token: unknown): AdminRole | null {
  if (typeof token !== 'string') return null;
  const [role, expires, signature, ...rest] = token.split('.');
  const [knownRole, password] = passwords().find(([name]) => name === role) ?? [];
  if (!password || !signature || rest.length || !(Number(expires) > Date.now())) return null;
  return same(signature, sign(`${role}.${expires}`, password)) ? knownRole : null;
}

/** Preuve remise au joueur qui prend un pseudo : elle seule permet de le reprendre, avec son score. */
export const playerToken = (roomCode: string, pseudo: string) =>
  createHmac('sha256', process.env.APP_SECRET ?? '').update(JSON.stringify(['player', roomCode, pseudo])).digest('base64url');

export const ownsPseudo = (roomCode: string, pseudo: string, token: unknown) =>
  typeof token === 'string' && same(token, playerToken(roomCode, pseudo));
