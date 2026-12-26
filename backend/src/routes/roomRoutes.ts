// src/routes/roomRoutes.js
import express = require('express');
import roomController = require('../controllers/roomController');
import middlewaresAuthModule = require('../middlewares/auth');
const { verifyAdminAuth } = middlewaresAuthModule;

const router = express.Router();

// Routes pour la gestion des salles
router.get('/list', verifyAdminAuth, roomController.listAllRooms);
router.post('/close', verifyAdminAuth, roomController.closeRoom);
router.post('/kickPlayer', verifyAdminAuth, roomController.kickPlayer);

export = router;