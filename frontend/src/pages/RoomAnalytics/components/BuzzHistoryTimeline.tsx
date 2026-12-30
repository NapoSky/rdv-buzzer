// src/pages/RoomAnalytics/components/BuzzHistoryTimeline.jsx
import React, { useState } from 'react';
import { cn } from '../../../components/ui/cn';

const badgeClass = 'tw:rounded-xl tw:px-2 tw:py-1 tw:text-xs tw:font-semibold tw:max-[481px]:text-[0.7rem]';
const verdictColors = {
  'correct': 'tw:bg-[rgb(76_175_80/0.2)] tw:text-[#4caf50]',
  'correct-full': 'tw:bg-[rgb(0_200_81/0.2)] tw:text-[#00c851]',
  'incorrect': 'tw:bg-[rgb(244_67_54/0.2)] tw:text-[#f44336]',
  'skipped': 'tw:bg-[rgb(158_158_158/0.2)] tw:text-[#9e9e9e]',
};
const cellClass = 'tw:border-0 tw:border-b tw:border-solid tw:border-line tw:px-3 tw:py-2 tw:text-left tw:dark:border-line-dark tw:max-[769px]:px-2 tw:max-[769px]:py-1.5 tw:max-[481px]:px-1.5 tw:max-[481px]:py-1';
const headCellClass = cn(cellClass, 'tw:text-[0.8rem] tw:uppercase tw:tracking-wide tw:text-ink-soft tw:dark:text-ink-soft-dark tw:max-[481px]:text-[0.7rem]');
const monoCellClass = cn(cellClass, 'tw:font-mono tw:max-[481px]:text-[0.65rem]');
const syncBadgeClass = 'tw:inline-block tw:rounded-lg tw:px-2 tw:py-0.5 tw:text-xs tw:font-semibold tw:max-[481px]:text-[0.65rem]';
const detailRowClass = 'tw:mb-3 tw:text-[0.9rem] tw:text-ink-soft tw:dark:text-ink-soft-dark tw:max-[481px]:text-[0.85rem]';
const detailLabelClass = 'tw:mr-2 tw:text-ink tw:dark:text-ink-dark';

/**
 * Timeline affichant l'historique des buzz events
 */
function BuzzHistoryTimeline({ historyData }) {
  const [expandedEvent, setExpandedEvent] = useState(null);

  if (!historyData || !historyData.events || historyData.events.length === 0) {
    return <div className="tw:p-8 tw:text-center tw:italic tw:text-ink-soft tw:dark:text-ink-soft-dark">Aucun buzz enregistré pour le moment</div>;
  }

  const formatTime = (timestamp) => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString('fr-FR', { 
      hour: '2-digit', 
      minute: '2-digit', 
      second: '2-digit',
      fractionalSecondDigits: 3
    });
  };

  const formatTimeDelta = (delta) => {
    if (delta === 0) return '0ms (Gagnant)';
    return `+${Math.round(delta)}ms`;
  };

  const getVerdictBadge = (verdict) => {
    const badges = {
      'correct': { label: '✓ Correct', class: 'correct' },
      'correct_artist': { label: '✓ Artiste', class: 'correct' },
      'correct_title': { label: '✓ Titre', class: 'correct' },
      'correct_both': { label: '✓✓ Complet', class: 'correct-full' },
      'all_good': { label: '✓✓ Parfait', class: 'correct-full' },
      'incorrect': { label: '✗ Incorrect', class: 'incorrect' },
      'skipped': { label: '⏭ Passé', class: 'skipped' },
      'pending': { label: '⏭ Passé/En attente', class: 'skipped' }
    };
    return badges[verdict] || badges.pending;
  };

  const toggleExpand = (index) => {
    setExpandedEvent(expandedEvent === index ? null : index);
  };

  return (
    <div>
      <div className="tw:mb-4 tw:flex tw:items-center tw:justify-between tw:rounded-lg tw:bg-black/[0.03] tw:px-4 tw:py-3 tw:text-[0.95rem] tw:dark:bg-white/5 tw:max-[769px]:flex-col tw:max-[769px]:items-start tw:max-[769px]:gap-2 tw:max-[769px]:px-3 tw:max-[769px]:py-2 tw:max-[769px]:text-[0.85rem]">
        <span>Total d'events: {historyData.totalEvents}</span>
        <span>Affichés: {historyData.events.length}</span>
      </div>

      <div className="tw:flex tw:flex-col tw:gap-6 tw:max-[481px]:gap-3">
        {historyData.events.map((event, index) => (
          <div key={index} className="tw:overflow-hidden tw:rounded-lg tw:border tw:border-solid tw:border-line tw:bg-white tw:shadow-[0_2px_8px_rgb(0_0_0/0.08)] tw:transition tw:hover:-translate-y-0.5 tw:hover:shadow-[0_4px_16px_rgb(0_0_0/0.15)] tw:dark:border-line-dark tw:dark:bg-surface-dark">
            <div 
              className="tw:flex tw:cursor-pointer tw:items-center tw:justify-between tw:gap-4 tw:bg-black/[0.02] tw:p-4 tw:transition-colors tw:hover:bg-black/5 tw:dark:bg-white/5 tw:dark:hover:bg-white/10 tw:max-[769px]:flex-col tw:max-[769px]:items-start tw:max-[769px]:gap-3 tw:max-[769px]:p-3 tw:max-[481px]:p-2.5"
              onClick={() => toggleExpand(index)}
            >
              <div className="tw:flex tw:min-w-0 tw:flex-wrap tw:items-center tw:gap-4 tw:max-[769px]:w-full tw:max-[481px]:flex-col tw:max-[481px]:items-start tw:max-[481px]:gap-2">
                <span className="tw:font-mono tw:text-[0.9rem] tw:text-ink-soft tw:dark:text-ink-soft-dark tw:max-[481px]:text-[0.8rem]">{formatTime(event.timestamp)}</span>
                <span className="tw:max-w-full tw:break-words tw:text-[1.1rem] tw:font-bold tw:text-brand tw:max-[769px]:text-base tw:max-[481px]:text-[0.95rem]">🏆 {event.winner}</span>
                {event.verdict && (() => {
                  const verdictInfo = getVerdictBadge(event.verdict);
                  return <span className={cn(badgeClass, verdictColors[verdictInfo.class])}>{verdictInfo.label}</span>;
                })()}
                {event.hadEquality && <span className={cn(badgeClass, 'tw:bg-[rgb(255_152_0/0.2)] tw:text-[#ff9800]')}>Égalité</span>}
                {event.hadRandomTiebreak && <span className={cn(badgeClass, 'tw:bg-[rgb(156_39_176/0.2)] tw:text-[#9c27b0] tw:dark:text-[#ce93d8]')}>Départage aléatoire</span>}
              </div>
              <div className="tw:flex tw:items-center tw:gap-4 tw:whitespace-nowrap tw:text-[0.85rem] tw:text-ink-soft tw:dark:text-ink-soft-dark tw:max-[769px]:w-full tw:max-[769px]:flex-wrap tw:max-[769px]:gap-2 tw:max-[769px]:text-[0.8rem] tw:max-[481px]:text-xs">
                <span>Grace: {Math.round(event.gracePeriod)}ms</span>
                <span>Candidats: {event.totalCandidates}</span>
                <span>Synced: {event.syncedCount}/{event.totalCandidates}</span>
                <span className="tw:ml-2 tw:text-[0.8rem]">
                  {expandedEvent === index ? '▼' : '▶'}
                </span>
              </div>
            </div>

            {expandedEvent === index && (
              <div className="tw:border-0 tw:border-t tw:border-solid tw:border-line tw:p-6 tw:dark:border-line-dark tw:max-[769px]:p-4 tw:max-[481px]:p-3">
                <div className={detailRowClass}>
                  <strong className={detailLabelClass}>Période de grâce:</strong> {Math.round(event.gracePeriod)}ms
                </div>
                <div className={detailRowClass}>
                  <strong className={detailLabelClass}>Seuil d'égalité:</strong> {Math.round(event.equalityThreshold)}ms
                </div>

                <div className="tw:mt-6 tw:overflow-x-auto">
                  <h4 className="tw:m-0 tw:mb-4 tw:text-xl tw:font-medium">Candidats ({event.candidates.length}):</h4>
                  <table className="tw:w-full tw:border-collapse tw:text-[0.85rem] tw:max-[769px]:text-xs tw:max-[481px]:text-[0.7rem]">
                    <thead className="tw:bg-black/[0.03] tw:dark:bg-white/5">
                      <tr>
                        <th className={headCellClass}>Pos</th>
                        <th className={headCellClass}>Pseudo</th>
                        <th className={headCellClass}>Delta</th>
                        <th className={headCellClass}>Latence</th>
                        <th className={headCellClass}>Sync</th>
                      </tr>
                    </thead>
                    <tbody>
                      {event.candidates.map((candidate, idx) => {
                        const isWinner = candidate.socketId === event.winnerSocketId;
                        return (
                          <tr 
                            key={idx}
                            className={isWinner ? 'tw:bg-[rgb(76_175_80/0.1)] tw:font-semibold' : undefined}
                          >
                            <td className={cellClass}>{idx + 1}</td>
                            <td className={cellClass}>
                              {candidate.pseudo}
                              {isWinner && ' 🏆'}
                              {candidate.wasEqual && ' ≈'}
                            </td>
                            <td className={cn(monoCellClass, 'tw:text-ink-soft tw:dark:text-ink-soft-dark')}>
                              {formatTimeDelta(candidate.delta)}
                            </td>
                            <td className={monoCellClass}>{Math.round(candidate.latency)}ms</td>
                            <td className={cellClass}>
                              {candidate.isSynced ? (
                                <span className={cn(syncBadgeClass, 'tw:bg-[rgb(0_200_81/0.2)] tw:text-[#00c851]')}>✓</span>
                              ) : (
                                <span className={cn(syncBadgeClass, 'tw:bg-[rgb(244_67_54/0.2)] tw:text-[#f44336]')}>✗</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export default BuzzHistoryTimeline;
