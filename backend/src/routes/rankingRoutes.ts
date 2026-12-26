// backend/src/routes/rankingRoutes.js
import express = require('express');
import rankingController = require('../controllers/rankingController');
import middlewaresAuthModule = require('../middlewares/auth');
const { verifyAdminAuth } = middlewaresAuthModule;

const router = express.Router();

// Route publique pour récupérer le classement global
router.get('/', rankingController.getGlobalRanking);

// Routes protégées pour manipuler les données de classement
router.post('/save', verifyAdminAuth, rankingController.saveGlobalRanking);
router.post('/deletePseudo', verifyAdminAuth, rankingController.deletePseudo);
router.post('/modifyEntry', verifyAdminAuth, rankingController.modifyEntry);
router.post('/purge', verifyAdminAuth, rankingController.purgeRanking);

export = router;