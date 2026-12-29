// src/routes/index.js
import express = require('express');
import adminRoutes = require('./adminRoutes');
import rankingRoutes = require('./rankingRoutes');
import roomRoutes = require('./roomRoutes');
import spotifyRoutes = require('./spotifyRoutes');

const router = express.Router();

// Montage des différentes routes
router.use('/admin', adminRoutes);
router.use('/ranking', rankingRoutes);
router.use('/rooms', roomRoutes);
router.use('/spotify', spotifyRoutes);

export = router;