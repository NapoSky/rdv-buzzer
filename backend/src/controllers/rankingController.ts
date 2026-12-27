import type { Request, Response } from 'express';
import Ranking = require('../models/Ranking');
import utilsHelpersModule = require('../utils/helpers');
const { getFormattedTimestamp } = utilsHelpersModule;
import logger = require('../utils/logger');

async function getGlobalRanking(req: Request, res: Response) {
  const { month: requestedMonth, year: requestedYear, from, to, raw } = req.query;
  const month = typeof requestedMonth === 'string' ? requestedMonth : undefined;
  const year = typeof requestedYear === 'string' ? requestedYear : undefined;
  if (requestedYear !== year || requestedMonth !== month) {
    return res.status(400).json({ error: 'Les paramètres year et month doivent être des valeurs uniques' });
  }

  try {
    let rankingArray = await Ranking.load();
    // Filtrez les entrées non-admin
    rankingArray = rankingArray.filter(player => !player.isAdmin);

    let filteredRanking = rankingArray;
    if (month && year) {
      filteredRanking = await Ranking.filterByMonthYear(month, year);
    } else if (year) {
      filteredRanking = await Ranking.filterByYear(year);
    } else if (from && to) {
      filteredRanking = await Ranking.filterByDate(from, to);
    }
    
    // Si raw est présent, renvoyer les entrées filtrées et individuelles
    if (raw) {
      return res.json(filteredRanking);
    }
    
    const aggregatedRanking = await Ranking.getAggregated(filteredRanking);
    res.json(aggregatedRanking);
  } catch (err) {
    logger.error('RANKING', 'Erreur lors de la récupération du classement', err);
    res.status(500).json({ error: 'Erreur interne du serveur (Redis)' });
  }
}

async function saveGlobalRanking(req, res) {
  let { ranking } = req.body;
  
  // Validation stricte du type
  if (!ranking || !Array.isArray(ranking)) {
    return res.status(400).json({ error: 'Classement manquant ou invalide (doit être un tableau)' });
  }
  
  // Ajout du timestamp si absent
  ranking = ranking.map(player => ({
    ...player,
    timestamp: player.timestamp || getFormattedTimestamp()
  }));
  
  try {
    await Ranking.save(ranking);
    res.json({ success: true });
  } catch (err) {
    logger.error('RANKING', 'Erreur lors de la sauvegarde du classement', err);
    res.status(500).json({ error: 'Erreur interne du serveur' });
  }
}

async function deletePseudo(req, res) {
  const { pseudo } = req.body;
  if (!pseudo) {
    return res.status(400).json({ error: 'Pseudo manquant' });
  }
  
  try {
    const saved = await Ranking.update(ranking => ranking.filter(entry => entry.pseudo !== pseudo));
    if (!saved) return res.status(500).json({ error: 'Erreur interne du serveur' });
    res.json({ success: true });
  } catch (err) {
    logger.error('RANKING', 'Erreur lors de la suppression du pseudo', err);
    res.status(500).json({ error: 'Erreur interne du serveur' });
  }
}

async function modifyEntry(req, res) {
  const { pseudo, entryIndex, score } = req.body;
  if (!pseudo || entryIndex === undefined) {
    return res.status(400).json({ error: 'Pseudo et index d\'entrée obligatoires' });
  }
  
  try {
    const saved = await Ranking.update(ranking => {
      let matchIndex = 0;
      const targetIndex = ranking.findIndex(entry => {
        if (entry.pseudo !== pseudo) return false;
        return matchIndex++ === entryIndex;
      });
      if (targetIndex === -1) return null;

      // Si le score envoyé est vide ou invalide, on supprime l'entrée
      if (score === '' || isNaN(score)) {
        ranking.splice(targetIndex, 1);
      } else {
        ranking[targetIndex].score = Number(score);
        ranking[targetIndex].timestamp = getFormattedTimestamp();
      }
      return ranking;
    });
    if (saved === null) return res.status(404).json({ error: 'Entrée non trouvée' });
    if (!saved) return res.status(500).json({ error: 'Erreur interne du serveur' });
    res.json({ success: true });
  } catch (err) {
    logger.error('RANKING', 'Erreur lors de la modification de l\'entrée', err);
    res.status(500).json({ error: 'Erreur interne du serveur' });
  }
}

async function purgeRanking(req, res) {
  try {
    // On remplace le classement existant par un tableau vide
    await Ranking.save([]);
    res.json({ success: true });
  } catch (err) {
    logger.error('RANKING', 'Erreur lors de la purge du classement', err);
    res.status(500).json({ error: 'Erreur interne du serveur' });
  }
}

async function closeRoom(req, res) {
  const { roomCode } = req.body;
  const { Room } = require('../models/Room') as typeof import('../models/Room');
  const room = Room.get(roomCode);
  
  if (!room) {
    return res.status(404).json({ error: 'Salle inexistante' });
  }

  // Extraire les joueurs non-admin de la salle
  const players = Object.values(room.players).filter(player => !player.isAdmin);

  const saved = await Ranking.append(players.map(player => ({
    pseudo: player.pseudo,
    score: player.score,
    isAdmin: false,
    timestamp: getFormattedTimestamp(),
  })));
  if (!saved) return res.status(500).json({ error: 'Erreur interne du serveur' });

  // Fermer la salle
  const io = require('../socket').getIO();
  io.to(roomCode).emit('room_closed');
  Room.delete(roomCode);

  res.json({ success: true });
}

export = {
  getGlobalRanking,
  saveGlobalRanking,
  deletePseudo,
  modifyEntry,
  purgeRanking,
  closeRoom
};