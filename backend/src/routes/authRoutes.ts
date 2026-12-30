import express = require('express');
import { login } from '../services/authService';

const router = express.Router();

// Pas de limite d'essais : sur un même Wi-Fi ou derrière un proxy, tout le monde a la même adresse,
// et un joueur pourrait bloquer l'admin. Chaque essai coûte un calcul scrypt, la longueur du mot de passe fait le reste.
router.post('/login', async (req, res) => {
  const token = await login(req.body?.password);
  if (!token) return res.status(401).json({ error: 'Mot de passe incorrect' });
  res.json({ token });
});

export = router;
