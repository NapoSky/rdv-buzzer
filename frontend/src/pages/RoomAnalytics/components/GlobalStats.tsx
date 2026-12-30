// src/pages/RoomAnalytics/components/GlobalStats.jsx
import React from 'react';

/**
 * Affiche les statistiques globales de la salle
 */
function GlobalStats({ summaryData }) {
  if (!summaryData || !summaryData.stats) {
    return <div className="tw:p-8 tw:text-center tw:italic tw:text-ink-soft tw:dark:text-ink-soft-dark">Aucune statistique disponible</div>;
  }

  const { stats } = summaryData;

  const statsCards = [
    {
      icon: '🎯',
      label: 'Total Buzz',
      value: stats.totalBuzzes,
      color: '#2196F3'
    },
    {
      icon: '⚖️',
      label: "Buzz avec égalité",
      value: `${stats.totalWithEquality} (${stats.equalityRate}%)`,
      color: '#FF9800'
    },
    {
      icon: '🎲',
      label: 'Départages aléatoires',
      value: `${stats.totalRandomTiebreak} (${stats.randomTiebreakRate}%)`,
      color: '#9C27B0'
    },
    {
      icon: '⏱️',
      label: 'Période de grâce moy.',
      value: `${stats.avgGracePeriod}ms`,
      color: '#4CAF50'
    },
    {
      icon: '📏',
      label: "Seuil d'égalité moy.",
      value: `${stats.avgEqualityThreshold}ms`,
      color: '#00BCD4'
    },
    {
      icon: '👥',
      label: 'Candidats moy. par buzz',
      value: stats.avgCandidatesPerBuzz,
      color: '#FFC107'
    }
  ];

  return (
    <div>
      <div className="tw:grid tw:grid-cols-[repeat(auto-fit,minmax(250px,1fr))] tw:gap-6 tw:max-[769px]:grid-cols-2 tw:max-[769px]:gap-4 tw:max-[481px]:grid-cols-1 tw:max-[481px]:gap-3">
        {statsCards.map((card, index) => (
          <div 
            key={index} 
            className="tw:flex tw:items-center tw:gap-4 tw:rounded-xl tw:border-0 tw:border-l-4 tw:border-solid tw:bg-black/[0.03] tw:p-6 tw:transition tw:hover:-translate-y-1 tw:hover:shadow-lg tw:dark:bg-white/5 tw:max-[769px]:p-4 tw:max-[481px]:gap-3 tw:max-[481px]:p-3"
            style={{ borderLeftColor: card.color }}
          >
            <div className="tw:text-[2.5rem] tw:leading-none tw:max-[769px]:text-[2rem] tw:max-[481px]:text-[1.75rem]">{card.icon}</div>
            <div className="tw:min-w-0 tw:flex-1">
              <div className="tw:mb-2 tw:text-[0.85rem] tw:uppercase tw:tracking-wide tw:text-ink-soft tw:dark:text-ink-soft-dark tw:max-[769px]:text-[0.8rem] tw:max-[481px]:mb-1 tw:max-[481px]:text-xs">{card.label}</div>
              <div className="tw:text-2xl tw:font-bold tw:max-[769px]:text-xl tw:max-[481px]:text-[1.1rem]">{card.value}</div>
            </div>
          </div>
        ))}
      </div>

      {summaryData.historySize > 0 && (
        <div className="tw:mt-8 tw:rounded-lg tw:border-0 tw:border-l-4 tw:border-solid tw:border-[#2196F3] tw:bg-[rgb(33_150_243/0.1)] tw:p-4 tw:text-[0.9rem] tw:max-[769px]:mt-6 tw:max-[769px]:p-3 tw:max-[769px]:text-[0.85rem] tw:max-[481px]:mt-4 tw:max-[481px]:p-2.5 tw:max-[481px]:text-[0.8rem]">
          <p className="tw:m-0">
            📊 Données basées sur les <strong className="tw:text-brand">{summaryData.historySize}</strong> derniers buzz enregistrés
          </p>
        </div>
      )}
    </div>
  );
}

export default GlobalStats;
