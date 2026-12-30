// src/pages/RoomAnalytics/components/SyncTable.jsx
import React from 'react';
import { cn } from '../../../components/ui/cn';

const cellClass = 'tw:border-0 tw:border-b tw:border-solid tw:border-line tw:px-4 tw:py-3 tw:text-left tw:dark:border-line-dark tw:max-[769px]:px-2 tw:max-[769px]:py-2.5 tw:max-[481px]:px-[0.3rem] tw:max-[481px]:py-1.5';
const headCellClass = cn(cellClass, 'tw:text-[0.85rem] tw:font-bold tw:uppercase tw:tracking-wide tw:text-ink-soft tw:dark:text-ink-soft-dark tw:max-[769px]:text-xs tw:max-[481px]:text-[0.7rem]');
const monoCellClass = cn(cellClass, 'tw:font-mono');
const badgeClass = 'tw:inline-block tw:whitespace-nowrap tw:rounded-xl tw:px-3 tw:py-1 tw:text-[0.8rem] tw:font-semibold tw:max-[769px]:px-2.5 tw:max-[769px]:text-xs tw:max-[481px]:px-2 tw:max-[481px]:text-[0.7rem]';
const emptyClass = 'tw:p-8 tw:text-center tw:italic tw:text-ink-soft tw:dark:text-ink-soft-dark';

/**
 * Tableau affichant les données de synchronisation des clients
 */
function SyncTable({ syncData }) {
  if (!syncData || !syncData.players || syncData.players.length === 0) {
    return <div className={emptyClass}>Aucun joueur connecté</div>;
  }

  const getQualityColor = (quality) => {
    switch (quality) {
      case 'excellent': return '#00c851';
      case 'good': return '#4caf50';
      case 'fair': return '#ff9800';
      case 'poor': return '#f44336';
      default: return '#9e9e9e';
    }
  };

  const getQualityLabel = (quality) => {
    switch (quality) {
      case 'excellent': return 'Excellent';
      case 'good': return 'Bon';
      case 'fair': return 'Moyen';
      case 'poor': return 'Mauvais';
      default: return 'Inconnu';
    }
  };

  const formatLatency = (latency) => {
    if (latency === null || latency === undefined) return 'N/A';
    return `${Math.round(latency)}ms`;
  };

  const formatOffset = (offset) => {
    if (offset === null || offset === undefined) return 'N/A';
    return `${offset > 0 ? '+' : ''}${Math.round(offset)}ms`;
  };

  return (
    <div>
      <div className="tw:mb-4 tw:flex tw:items-center tw:justify-between tw:rounded-lg tw:bg-black/[0.03] tw:px-4 tw:py-3 tw:text-[0.95rem] tw:dark:bg-white/5 tw:max-[769px]:flex-col tw:max-[769px]:items-start tw:max-[769px]:gap-2 tw:max-[769px]:px-3 tw:max-[769px]:py-2.5 tw:max-[769px]:text-[0.85rem]">
        <span>Total: {syncData.totalPlayers}</span>
        <span className="tw:font-bold tw:text-brand">
          Synchronisés: {syncData.syncedPlayers}/{syncData.totalPlayers}
          ({Math.round((syncData.syncedPlayers / syncData.totalPlayers) * 100)}%)
        </span>
      </div>

      <div className="tw:overflow-x-auto tw:rounded-lg tw:border tw:border-solid tw:border-line tw:dark:border-line-dark">
        <table className="tw:w-full tw:border-collapse tw:text-[0.9rem] tw:max-[769px]:text-[0.8rem] tw:max-[481px]:text-[0.7rem]">
          <thead className="tw:bg-black/[0.03] tw:dark:bg-white/5">
            <tr>
              <th className={headCellClass}>Pseudo</th>
              <th className={headCellClass}>Score</th>
              <th className={cn(headCellClass, 'tw:max-[481px]:hidden')}>Sync</th>
              <th className={headCellClass}>Offset</th>
              <th className={headCellClass}>Latence moy.</th>
              <th className={cn(headCellClass, 'tw:max-[481px]:hidden')}>Jitter</th>
              <th className={headCellClass}>Samples</th>
              <th className={headCellClass}>Qualité</th>
            </tr>
          </thead>
          <tbody>
            {syncData.players.map((player) => (
              <tr key={player.socketId} className={cn('tw:hover:bg-black/5 tw:dark:hover:bg-white/5', !player.isSynced && 'tw:bg-[rgb(255_152_0/0.1)]')}>
                <td className={cn(cellClass, 'tw:font-semibold')}>{player.pseudo}</td>
                <td className={cn(cellClass, 'tw:font-bold tw:text-brand')}>{player.score}</td>
                <td className={cn(cellClass, 'tw:max-[481px]:hidden')}>
                  {player.isSynced ? (
                    <span className={cn(badgeClass, 'tw:bg-[rgb(0_200_81/0.2)] tw:text-[#00c851]')}>✓ Synced</span>
                  ) : (
                    <span className={cn(badgeClass, 'tw:bg-[rgb(244_67_54/0.2)] tw:text-[#f44336]')}>✗ Non synced</span>
                  )}
                </td>
                <td className={monoCellClass}>{formatOffset(player.timeOffset)}</td>
                <td className={monoCellClass}>{formatLatency(player.averageLatency)}</td>
                <td className={cn(monoCellClass, 'tw:max-[481px]:hidden')}>{player.latencyJitter ? `±${player.latencyJitter}ms` : 'N/A'}</td>
                <td className={cn(cellClass, 'tw:text-ink-soft tw:dark:text-ink-soft-dark')}>{player.latencySamples}</td>
                <td className={cellClass}>
                  <span
                    className={cn(badgeClass, 'tw:text-white')}
                    style={{ backgroundColor: getQualityColor(player.connectionQuality) }}
                  >
                    {getQualityLabel(player.connectionQuality)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default SyncTable;
