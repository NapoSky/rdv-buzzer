import { verifyToken } from '../services/authService';

function verifyAdminAuth(req, res, next) {
  const role = verifyToken(req.headers.authorization?.replace(/^Bearer /, ''));
  if (!role) return res.status(401).json({ error: 'Session administrateur absente ou expirée' });

  res.locals.adminRole = role;
  next();
}

/** À placer après verifyAdminAuth. */
function requireFullAdmin(_req, res, next) {
  if (res.locals.adminRole !== 'admin_full') return res.status(403).json({ error: 'Réservé à l\'administrateur' });
  next();
}

export = {
  verifyAdminAuth,
  requireFullAdmin
};
