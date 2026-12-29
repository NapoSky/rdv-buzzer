// src/routes/spotifyRoutes.js
import express = require('express');
import spotifyController = require('../controllers/spotifyController');
import middlewaresAuthModule = require('../middlewares/auth');
const { verifyAdminAuth } = middlewaresAuthModule;

const router = express.Router();

// Routes d'authentification et de callback
router.get('/auth-url/:roomCode', verifyAdminAuth, spotifyController.getAuthUrl);
router.get('/callback', spotifyController.handleCallback);

// Routes de gestion Spotify
router.get('/status/:roomCode', verifyAdminAuth, spotifyController.getStatus);
router.post('/disconnect/:roomCode', verifyAdminAuth, spotifyController.disconnectSpotify);
router.get('/devices/:roomCode', verifyAdminAuth, spotifyController.getDevices);
router.post('/pause/:roomCode', verifyAdminAuth, spotifyController.pausePlayback);
router.post('/play/:roomCode', verifyAdminAuth, spotifyController.resumePlayback);
router.post('/next/:roomCode', verifyAdminAuth, spotifyController.skipToNext);
router.post('/previous/:roomCode', verifyAdminAuth, spotifyController.skipToPrevious);

export = router;