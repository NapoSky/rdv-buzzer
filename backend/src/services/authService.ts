import { createHmac, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';

export type AdminRole = 'admin_full' | 'admin_operator';

const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

// Rôles et leur mot de passe, lus à chaque appel : l'opérateur est optionnel, un rôle sans mot de passe n'existe pas
const roles = (): [AdminRole, string | undefined][] => [
  ['admin_full', process.env.ADMIN_PASSWORD],
  ['admin_operator', process.env.OPERATOR_PASSWORD],
];

// scrypt rend chaque essai de mot de passe coûteux, sans jamais bloquer personne.
// La clé d'un rôle n'est recalculée que si son mot de passe ou APP_SECRET change.
const keys = new Map<AdminRole, { password: string; salt: string; key: Buffer }>();
function keyOf(role: AdminRole, password: string) {
  const salt = process.env.APP_SECRET ?? '';
  let entry = keys.get(role);
  if (entry?.password !== password || entry.salt !== salt) keys.set(role, entry = { password, salt, key: scryptSync(password, salt, 32) });
  return entry.key;
}

// Asynchrone : les essais ne doivent pas retarder la partie
const deriveAttempt = (password: string) => new Promise<Buffer>((resolve, reject) => {
  scrypt(password, process.env.APP_SECRET ?? '', 32, (error, key) => error ? reject(error) : resolve(key));
});

// Le mot de passe fait partie de la clé : le changer déconnecte les sessions de ce rôle
const sign = (payload: string, key: Buffer) => createHmac('sha256', key).update(payload).digest('base64url');

/** Jeton `rôle.expiration.signature`, ou null si le mot de passe est faux. */
export async function login(password: unknown): Promise<string | null> {
  if (typeof password !== 'string') return null;
  const attempt = await deriveAttempt(password);
  const [role, expected] = roles().find(([name, value]) => value && timingSafeEqual(attempt, keyOf(name, value))) ?? [];
  if (!role) return null;
  const payload = `${role}.${Date.now() + SESSION_MS}`;
  return `${payload}.${sign(payload, keyOf(role, expected))}`;
}

export function verifyToken(token: unknown): AdminRole | null {
  if (typeof token !== 'string') return null;
  const [role, expires, signature, ...rest] = token.split('.');
  const [knownRole, password] = roles().find(([name]) => name === role) ?? [];
  if (!password || !signature || rest.length || !(Number(expires) > Date.now())) return null;
  const given = Buffer.from(signature);
  const valid = Buffer.from(sign(`${role}.${expires}`, keyOf(knownRole, password)));
  return given.length === valid.length && timingSafeEqual(given, valid) ? knownRole : null;
}
