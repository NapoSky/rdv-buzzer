// src/routes/index.js
import express = require('express');
import adminRoutes = require('./adminRoutes');
import authRoutes = require('./authRoutes');
import rankingRoutes = require('./rankingRoutes');
import roomRoutes = require('./roomRoutes');
import spotifyRoutes = require('./spotifyRoutes');

const router = express.Router();

// Montage des différentes routes
router.use('/auth', authRoutes);
router.use('/admin', adminRoutes);
router.use('/ranking', rankingRoutes);
router.use('/rooms', roomRoutes);
router.use('/spotify', spotifyRoutes);

export = router;