// src/pages/RoomAnalytics/RoomAnalytics.jsx
import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getFullAnalytics } from '../../services/api/analyticsApi';
import SyncTable from './components/SyncTable';
import BuzzHistoryTimeline from './components/BuzzHistoryTimeline';
import GlobalStats from './components/GlobalStats';
import Button from '../../components/ui/Button';
import { cardClass } from '../../components/ui/Card';
import { cn } from '../../components/ui/cn';

const pageClass = 'tw:mx-auto tw:max-w-[1400px] tw:p-8 tw:max-[769px]:p-4 tw:max-[481px]:p-3';
// `min-w-0` : les tableaux défilent dans leur carte au lieu d'élargir la page
const sectionClass = cn(cardClass, 'tw:min-w-0 tw:p-6 tw:max-[769px]:p-4 tw:max-[481px]:p-3');
const sectionTitleClass = 'tw:m-0 tw:mb-4 tw:flex tw:items-center tw:gap-2 tw:text-2xl tw:font-bold tw:max-[769px]:text-[1.3rem] tw:max-[481px]:text-[1.1rem]';
const sectionIconClass = 'tw:text-[1.8rem] tw:max-[769px]:text-2xl tw:max-[481px]:text-[1.3rem]';

/**
 * Page d'analytics pour une salle
 * Affiche les données de synchronisation, l'historique des buzz et les statistiques
 */
function RoomAnalytics() {
  const { roomCode } = useParams();
  const navigate = useNavigate();

  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Fonction pour charger les analytics
  const loadAnalytics = useCallback(async () => {
    try {
      setRefreshing(true);
      const data = await getFullAnalytics(roomCode);
      setAnalytics(data);
      setError(null);
    } catch (err) {
      console.error('Erreur chargement analytics:', err);
      setError(err.response?.data?.error || 'Erreur lors du chargement des analytics');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [roomCode]);

  // Chargement initial
  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  // Auto-refresh toutes les 5 secondes
  useEffect(() => {
    if (!autoRefresh) return;

    const interval = setInterval(() => {
      loadAnalytics();
    }, 5000);

    return () => clearInterval(interval);
  }, [autoRefresh, loadAnalytics]);

  const handleBackClick = () => {
    navigate('/admin-panel');
  };

  const handleRefreshClick = () => {
    if (!refreshing) {
      loadAnalytics();
    }
  };

  if (loading) {
    return (
      <div className={pageClass}>
        <div className="tw:p-12 tw:text-center tw:text-[1.2rem] tw:text-ink-soft tw:dark:text-ink-soft-dark">
          Chargement des analytics...
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={pageClass}>
        <div className="tw:mb-4 tw:rounded-lg tw:bg-danger/10 tw:p-8 tw:text-center tw:text-[1.1rem] tw:text-danger tw:dark:text-[#ff8a95]">
          ❌ {error}
        </div>
        <Button variant="secondary" onClick={handleBackClick} className="tw:max-[769px]:w-full">
          Retour au panneau admin
        </Button>
      </div>
    );
  }

  return (
    <div className={pageClass}>
      <div className="tw:mb-8 tw:flex tw:items-center tw:justify-between tw:gap-4 tw:border-0 tw:border-b-2 tw:border-solid tw:border-brand tw:pb-4 tw:max-[769px]:flex-col tw:max-[769px]:items-stretch">
        <div>
          <h1 className="tw:m-0 tw:text-[2rem] tw:font-bold tw:max-[769px]:text-2xl tw:max-[481px]:text-[1.3rem]">
            Analytics de la salle{' '}
            <span className="tw:font-mono tw:text-2xl tw:text-brand tw:max-[769px]:text-[1.2rem] tw:max-[481px]:text-[1.1rem]">{roomCode}</span>
          </h1>
        </div>
        <Button variant="secondary" onClick={handleBackClick}>
          ← Retour
        </Button>
      </div>

      <div className="tw:mb-6 tw:flex tw:items-center tw:justify-end tw:gap-4 tw:max-[769px]:flex-col-reverse tw:max-[769px]:gap-3">
        <div className="tw:flex tw:items-center tw:gap-2 tw:text-[0.9rem]">
          <input
            type="checkbox"
            id="auto-refresh"
            className="tw:m-0 tw:size-[18px] tw:cursor-pointer"
            checked={autoRefresh}
            onChange={(e) => setAutoRefresh(e.target.checked)}
          />
          <label className="tw:m-0" htmlFor="auto-refresh">
            Actualisation automatique (5s)
          </label>
        </div>
        <Button
          size="sm"
          onClick={handleRefreshClick}
          className="tw:max-[769px]:w-full"
          disabled={refreshing}
        >
          {refreshing ? '⟳ Actualisation...' : '🔄 Actualiser'}
        </Button>
      </div>

      <div className="tw:grid tw:grid-cols-[minmax(0,1fr)] tw:gap-8 tw:max-[481px]:gap-4">
        {/* Section 1: Synchronisation clients */}
        <div className={sectionClass}>
          <h2 className={sectionTitleClass}>
            <span className={sectionIconClass}>📡</span>
            Synchronisation des clients
          </h2>
          <SyncTable syncData={analytics?.sync} />
        </div>

        {/* Section 2: Statistiques globales */}
        <div className={sectionClass}>
          <h2 className={sectionTitleClass}>
            <span className={sectionIconClass}>📊</span>
            Statistiques globales
          </h2>
          <GlobalStats summaryData={analytics?.summary} />
        </div>

        {/* Section 3: Historique des buzz */}
        <div className={sectionClass}>
          <h2 className={sectionTitleClass}>
            <span className={sectionIconClass}>⏱️</span>
            Historique des buzz
          </h2>
          <BuzzHistoryTimeline historyData={analytics?.history} />
        </div>
      </div>
    </div>
  );
}

export default RoomAnalytics;
