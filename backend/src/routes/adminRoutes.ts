// src/routes/adminRoutes.js
import express = require('express');
import middlewaresAuthModule = require('../middlewares/auth');
const { verifyAdminAuth, requireFullAdmin } = middlewaresAuthModule;
import roomController = require('../controllers/roomController');
import rankingController = require('../controllers/rankingController');
import analyticsController = require('../controllers/analyticsController');

const router = express.Router();

// Protection de toutes les routes admin
router.use(verifyAdminAuth);

// Routes pour la gestion des salles
router.get('/sessions', roomController.listAllRooms);
router.post('/closeRoom', requireFullAdmin, roomController.closeRoom);
router.post('/kickPlayer', roomController.kickPlayer);

// Routes pour les analytics de salle
router.get('/rooms/:roomCode/analytics', analyticsController.getFullAnalytics);
router.get('/rooms/:roomCode/analytics/sync', analyticsController.getSyncAnalytics);
router.get('/rooms/:roomCode/analytics/buzz-history', analyticsController.getBuzzHistory);
router.get('/rooms/:roomCode/analytics/summary', analyticsController.getStatsSummary);

// Routes pour la gestion du classement
router.post('/saveGlobalRanking', requireFullAdmin, rankingController.saveGlobalRanking);
router.post('/deletePseudo', requireFullAdmin, rankingController.deletePseudo);
router.post('/modifyEntry', requireFullAdmin, rankingController.modifyEntry);
router.post('/purgeRanking', requireFullAdmin, rankingController.purgeRanking);

export = router;