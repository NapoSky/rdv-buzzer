// src/middlewares/logger.js
import logger = require('../utils/logger');

function errorHandler(err, req, res, next) {
  logger.error('HTTP', 'Erreur non gérée', err);
  res.status(500).json({ error: 'Erreur interne du serveur' });
}

export = {
  errorHandler
};