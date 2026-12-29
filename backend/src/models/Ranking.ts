import type { RankingEntry } from '../types/game';
import configDbModule = require('../config/db');
const { client: redisClient } = configDbModule;
import logger = require('../utils/logger');

const rankingKey = 'globalRanking';

// Keep the stored JSON array readable by older versions and preserve numeric precision.
const appendEntries = `
  local current = redis.call('GET', KEYS[1])
  if not current then
    return redis.call('SET', KEYS[1], ARGV[1])
  end

  local existing = string.match(current, '^%s*%[(.*)%]%s*$')
  if not existing or not pcall(cjson.decode, current) then
    return redis.error_reply('Invalid ranking JSON array')
  end

  local added = string.sub(ARGV[1], 2, -2)
  if added == '' then return 'OK' end
  if not string.find(existing, '%S') then
    return redis.call('SET', KEYS[1], ARGV[1])
  end
  return redis.call('SET', KEYS[1], '[' .. existing .. ',' .. added .. ']')
`;

// A ranking edit must not overwrite scores appended after it read the array.
const saveIfUnchanged = `
  if (redis.call('GET', KEYS[1]) or '') ~= ARGV[1] then return 0 end
  redis.call('SET', KEYS[1], ARGV[2])
  return 1
`;

class Ranking {
  static async append(entries: RankingEntry[]) {
    try {
      if (!redisClient.isOpen) return false;
      await redisClient.eval(appendEntries, {
        keys: [rankingKey],
        arguments: [JSON.stringify(entries)],
      });
      return true;
    } catch (error) {
      logger.error('REDIS', 'Erreur lors de l’ajout de scores au classement', error);
      return false;
    }
  }

  static async update(change: (ranking: RankingEntry[]) => RankingEntry[] | null) {
    try {
      if (!redisClient.isOpen) return false;
      for (let attempt = 0; attempt < 8; attempt++) {
        const current = (await redisClient.get(rankingKey))?.toString() ?? '';
        const ranking: RankingEntry[] = current ? JSON.parse(current) : [];
        const updated = change(ranking);
        if (updated === null) return null;

        const saved = await redisClient.eval(saveIfUnchanged, {
          keys: [rankingKey],
          arguments: [current, JSON.stringify(updated)],
        });
        if (saved === 1) return true;
      }
      logger.warn('REDIS', 'Modification du classement interrompue après plusieurs écritures concurrentes');
      return false;
    } catch (error) {
      logger.error('REDIS', 'Erreur lors de la modification du classement', error);
      return false;
    }
  }

  static async save(ranking: RankingEntry[]) {
    try {
      if (!redisClient.isOpen) {
        logger.warn('REDIS', 'Redis non connecté lors de la sauvegarde du classement');
        return false;
      }
      await redisClient.set(rankingKey, JSON.stringify(ranking));
      return true;
    } catch (error) {
      logger.error('REDIS', 'Erreur lors de la sauvegarde du classement', error);
      return false;
    }
  }

  static async load(): Promise<RankingEntry[]> {
    try {
      if (!redisClient.isOpen) {
        logger.warn('REDIS', 'Redis non connecté lors du chargement du classement');
        return [];
      }
      const data = await redisClient.get(rankingKey);
      return data ? JSON.parse(data as string) : [];
    } catch (error) {
      logger.error('REDIS', 'Erreur lors du chargement du classement', error);
      return [];
    }
  }

  static async filterByDate(from, to) {
    const ranking = await this.load();
    return ranking.filter(player => {
      if (player.timestamp) {
        const parts = player.timestamp.split("-");
        const day = parts[0], monthPart = parts[1], yearPart = "20" + parts[2];
        const playerDate = new Date(`${yearPart}-${monthPart}-${day}`);
        const fromDate = new Date(from);
        const toDate = new Date(to);
        return playerDate >= fromDate && playerDate <= toDate;
      }
      return false;
    });
  }

  static async filterByYear(year: string) {
    const ranking = await this.load();
    return ranking.filter(player => {
      if (player.timestamp) {
        const parts = player.timestamp.split("-");
        return parts[2] === year.slice(-2);
      }
      return false;
    });
  }

  static async filterByMonthYear(month: string, year: string) {
    const ranking = await this.load();
    return ranking.filter(player => {
      if (player.timestamp) {
        const parts = player.timestamp.split("-");
        return parts[1] === month && parts[2] === year.slice(-2);
      }
      return false;
    });
  }

  static async getAggregated(filteredRanking: RankingEntry[] | null = null) {
    const ranking = filteredRanking || await this.load();
    const aggregated = ranking.reduce<Record<string, Pick<RankingEntry, 'pseudo' | 'score'>>>((acc, entry) => {
      if (!entry.isAdmin) {
        if (acc[entry.pseudo]) {
          acc[entry.pseudo].score += entry.score;
        } else {
          acc[entry.pseudo] = { pseudo: entry.pseudo, score: entry.score };
        }
      }
      return acc;
    }, Object.create(null));

    const aggregatedRanking = Object.values(aggregated);
    aggregatedRanking.sort((a, b) => b.score - a.score);
    return aggregatedRanking;
  }
}

export = Ranking;