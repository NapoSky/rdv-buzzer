// src/routes/roomRoutes.js
import express = require('express');
import roomController = require('../controllers/roomController');
import middlewaresAuthModule = require('../middlewares/auth');
const { verifyAdminAuth, requireFullAdmin } = middlewaresAuthModule;

const router = express.Router();

// Publique : l'accueil vérifie le code saisi par un joueur
router.get('/:roomCode/exists', roomController.roomExists);

// Routes pour la gestion des salles
router.get('/list', verifyAdminAuth, roomController.listAllRooms);
router.post('/close', verifyAdminAuth, requireFullAdmin, roomController.closeRoom);
router.post('/kickPlayer', verifyAdminAuth, roomController.kickPlayer);

export = router;