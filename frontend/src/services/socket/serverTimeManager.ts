// src/services/socket/serverTimeManager.js

/**
 * Gestionnaire de temps serveur synchronisé (Singleton)
 * 
 * Ce module maintient une fonction getServerTime() accessible
 * sans dépendre du contexte React, utilisable dans les services.
 * 
 * Il doit être initialisé par le composant racine via setGetServerTime()
 */

let getServerTimeFn = null;

/**
 * Définit la fonction de récupération du temps serveur
 * Appelé par le ServerTimeProvider au démarrage
 * 
 * @param {Function} fn - Fonction getServerTime du hook useServerTime
 */
export function setGetServerTime(fn) {
  getServerTimeFn = fn;
}

/**
 * Obtient le timestamp serveur actuel
 * À utiliser partout à la place de Date.now()
 * 
 * @returns {number} - Timestamp serveur en millisecondes
 */
export function getServerTime() {
  if (getServerTimeFn) {
    return getServerTimeFn();
  }
  
  // Fallback : si pas encore initialisé, utiliser Date.now()
  // (cela peut arriver pendant les premiers instants de l'application)
  return Date.now();
}
