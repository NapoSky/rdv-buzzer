// src/routes/spotifyRoutes.js
import express = require('express');
import { rateLimit } from 'express-rate-limit';
import spotifyController = require('../controllers/spotifyController');
import middlewaresAuthModule = require('../middlewares/auth');
const { verifyAdminAuth } = middlewaresAuthModule;

const router = express.Router();

// Large pour une partie en cours (quelques appels par buzz), assez bas pour protéger le quota Spotify d'un martèlement
const limiter = () => rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false });
// Compté après l'authentification : un joueur sur le même Wi-Fi ne peut pas épuiser le quota de l'admin
const admin = [...verifyAdminAuth, limiter()];

// Routes d'authentification et de callback
router.get('/auth-url/:roomCode', admin, spotifyController.getAuthUrl);
router.get('/callback', limiter(), spotifyController.handleCallback);

// Routes de gestion Spotify
router.get('/status/:roomCode', admin, spotifyController.getStatus);
router.post('/disconnect/:roomCode', admin, spotifyController.disconnectSpotify);
router.get('/devices/:roomCode', admin, spotifyController.getDevices);
router.post('/pause/:roomCode', admin, spotifyController.pausePlayback);
router.post('/play/:roomCode', admin, spotifyController.resumePlayback);
router.post('/seek/:roomCode', admin, spotifyController.seekPlayback);
router.post('/mute/:roomCode', admin, spotifyController.mute);
router.post('/unmute/:roomCode', admin, spotifyController.unmute);
router.post('/next/:roomCode', admin, spotifyController.skipToNext);
router.post('/previous/:roomCode', admin, spotifyController.skipToPrevious);

export = router;