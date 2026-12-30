import express = require('express');
import { rateLimit } from 'express-rate-limit';
import { login } from '../services/authService';

const router = express.Router();

// Seuls les échecs comptent. Fenêtre courte : derrière un proxy, tout le monde partage la même adresse
router.use(rateLimit({
  windowMs: 60_000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Trop de tentatives, réessayez dans une minute' },
}));

router.post('/login', (req, res) => {
  const token = login(req.body?.password);
  if (!token) return res.status(401).json({ error: 'Mot de passe incorrect' });
  res.json({ token });
});

export = router;
