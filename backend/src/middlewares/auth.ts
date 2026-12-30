import { rateLimit } from 'express-rate-limit';
import { verifyToken } from '../services/authService';

const roleOf = (req) => verifyToken(req.headers.authorization?.replace(/^Bearer /, ''));

// Seuls les appels sans session valide sont comptés : un joueur sur le même Wi-Fi ne peut pas bloquer l'admin
const anonymousLimiter = rateLimit({
  windowMs: 60_000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: req => roleOf(req) !== null,
});

function checkSession(req, res, next) {
  const role = roleOf(req);
  if (!role) return res.status(401).json({ error: 'Session administrateur absente ou expirée' });

  res.locals.adminRole = role;
  next();
}

const verifyAdminAuth = [anonymousLimiter, checkSession];

/** À placer après verifyAdminAuth. */
function requireFullAdmin(_req, res, next) {
  if (res.locals.adminRole !== 'admin_full') return res.status(403).json({ error: 'Réservé à l\'administrateur' });
  next();
}

export = {
  verifyAdminAuth,
  requireFullAdmin
};
