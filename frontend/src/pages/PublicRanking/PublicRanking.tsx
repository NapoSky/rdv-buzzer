import React, { useState, useEffect } from 'react';
import axios from 'axios';
import * as Collapsible from '@radix-ui/react-collapsible';
import * as Tabs from '@radix-ui/react-tabs';
import * as Tooltip from '@radix-ui/react-tooltip';
import { 
  CalendarIcon, 
  ChevronDownIcon, 
  MagnifyingGlassIcon, 
  ClockIcon, 
  ChevronLeftIcon, 
  ChevronRightIcon,
  CaretSortIcon,
  StarFilledIcon,
} from '@radix-ui/react-icons';
import Button from '../../components/ui/Button';
import { cardClass } from '../../components/ui/Card';
import { inputClass } from '../../components/ui/Field';
import { cn } from '../../components/ui/cn';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL;

const filterTabClass = 'tw:flex tw:cursor-pointer tw:items-center tw:border-0 tw:border-b-2 tw:border-solid tw:border-transparent tw:bg-transparent tw:px-4 tw:py-3 tw:text-[0.95rem] tw:text-inherit tw:transition tw:data-[state=active]:border-brand tw:data-[state=active]:text-brand tw:dark:data-[state=active]:border-ranking-neon tw:dark:data-[state=active]:text-ranking-neon tw:max-[577px]:px-3';
const formRowClass = 'tw:mb-5 tw:flex tw:gap-4 tw:max-[769px]:flex-col';
const formGroupClass = 'tw:flex tw:min-w-0 tw:flex-1 tw:flex-col tw:gap-2';
const labelClass = 'tw:m-0 tw:text-[0.9rem] tw:font-medium';
const fieldClass = cn(inputClass, 'tw:min-w-0 tw:dark:scheme-dark');
const headCellClass = 'tw:border-0 tw:border-b tw:border-solid tw:border-black/10 tw:p-4 tw:text-left tw:text-[0.9rem] tw:font-semibold tw:uppercase tw:tracking-wider tw:text-[#666] tw:dark:border-white/10 tw:dark:text-[#aaa] tw:max-[601px]:sticky tw:max-[601px]:top-0 tw:max-[601px]:z-10 tw:max-[601px]:bg-white tw:max-[601px]:dark:bg-surface-dark tw:max-[577px]:px-2 tw:max-[577px]:py-3 tw:max-[577px]:text-xs tw:phone-short:py-2 tw:print:border-black';
const cellClass = 'tw:border-0 tw:border-b tw:border-solid tw:border-black/5 tw:p-4 tw:text-left tw:align-middle tw:break-words tw:dark:border-white/5 tw:max-[577px]:px-2 tw:max-[577px]:py-2 tw:max-[577px]:text-[0.85rem] tw:phone-short:py-1.5 tw:print:border-black';
const podiumClasses = [
  'tw:font-medium tw:bg-[linear-gradient(to_bottom,rgb(255_215_0/0.1),transparent)] tw:dark:bg-[linear-gradient(to_bottom,rgb(255_215_0/0.15),transparent)]',
  'tw:font-medium tw:bg-[linear-gradient(to_bottom,rgb(192_192_192/0.1),transparent)] tw:dark:bg-[linear-gradient(to_bottom,rgb(192_192_192/0.15),transparent)]',
  'tw:font-medium tw:bg-[linear-gradient(to_bottom,rgb(205_127_50/0.1),transparent)] tw:dark:bg-[linear-gradient(to_bottom,rgb(205_127_50/0.15),transparent)]',
];
const medalClass = "tw:relative tw:flex tw:items-center tw:justify-center tw:overflow-hidden tw:text-2xl tw:transition-transform tw:hover:-translate-y-0.5 tw:max-[577px]:text-xl tw:after:pointer-events-none tw:after:absolute tw:after:-top-1/2 tw:after:-left-1/2 tw:after:h-[200%] tw:after:w-[200%] tw:after:animate-shine tw:after:bg-[linear-gradient(to_bottom_right,rgb(255_255_255/0)_0%,rgb(255_255_255/0.4)_50%,rgb(255_255_255/0)_100%)] tw:after:content-['']";
const pageButtonClass = 'tw:flex tw:h-10 tw:cursor-pointer tw:items-center tw:justify-center tw:rounded-lg tw:border tw:border-solid tw:font-medium tw:transition tw:hover:-translate-y-0.5 tw:disabled:cursor-not-allowed tw:disabled:opacity-50 tw:disabled:hover:translate-y-0 tw:max-[769px]:h-9 tw:max-[769px]:text-[0.9rem]';
const pageIdleClass = 'tw:border-black/10 tw:bg-white/70 tw:text-ink tw:hover:bg-brand/10 tw:dark:border-white/10 tw:dark:bg-[rgb(40_40_50/0.5)] tw:dark:text-ink-dark tw:dark:hover:bg-ranking-neon/10';
const pageActiveClass = 'tw:border-brand tw:bg-brand tw:text-white tw:dark:border-ranking-neon tw:dark:bg-ranking-neon';
const pageNumberClass = 'tw:w-10 tw:p-0 tw:max-[769px]:w-9';
const pageNavClass = cn(pageButtonClass, pageIdleClass, 'tw:px-4 tw:max-[577px]:px-3');
const statClass = 'tw:flex tw:items-center tw:gap-[0.4rem] tw:max-[577px]:gap-1';
const statValueClass = 'tw:font-semibold tw:text-brand tw:dark:text-ranking-neon';

function PublicRanking() {
  const [globalRanking, setGlobalRanking] = useState([]);
  const [filterMonth, setFilterMonth] = useState('');
  const [filterYear, setFilterYear] = useState('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [filterType, setFilterType] = useState('monthly');
  const [isLoading, setIsLoading] = useState(true);
  const [totalEntries, setTotalEntries] = useState(0);
  const [uniquePlayers, setUniquePlayers] = useState(0);
  const [statsDate, setStatsDate] = useState('');
  const entriesPerPage = 10;

  // Récupérer le classement global
  const fetchGlobalRanking = async () => {
    setIsLoading(true);
    try {
      // Récupérer le classement agrégé pour l'affichage
      const res = await axios.get(`${BACKEND_URL}/api/ranking`);
      
      // Récupérer les données brutes pour les statistiques
      const resRaw = await axios.get(`${BACKEND_URL}/api/ranking?raw=true`);
      
      console.log("Données reçues du backend:", res.data);
      
      // S'assurer que res.data est un tableau
      const rankingData = Array.isArray(res.data) ? res.data : [];
      const rawData = Array.isArray(resRaw.data) ? resRaw.data : [];
      
      // Examiner la structure du premier élément
      if (rankingData.length > 0) {
        console.log("Premier élément:", rankingData[0]);
      }
      
      setGlobalRanking(rankingData);
      
      // Statistiques basées sur les données brutes
      setTotalEntries(rawData.length);
      const uniquePseudos = new Set(rawData.map(entry => entry.pseudo));
      setUniquePlayers(uniquePseudos.size);
      
      // Date de statistiques
      setStatsDate(new Date().toLocaleDateString('fr-FR', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      }));
    } catch (err) {
      console.error("Erreur lors du chargement du classement:", err);
      setGlobalRanking([]);
      setTotalEntries(0);
      setUniquePlayers(0);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchGlobalRanking();
  }, []);

  // Gérer le filtrage du classement
const handleFilterRanking = async (e) => {
  e.preventDefault();
  setIsLoading(true);
  setCurrentPage(1);
  
  try {
    const params: Record<string, string> = {};
    
    if (filterType === 'monthly' && filterMonth && filterYear) {
      // Format adéquat pour correspondre au format attendu par le backend
      const monthString = String(filterMonth).padStart(2, '0');
      const yearString = String(filterYear);
      params.month = monthString;
      params.year = yearString;
    } else if (filterType === 'dateRange' && filterFrom && filterTo) {
      // Format ISO pour les dates: YYYY-MM-DD
      // Ce format est directement fourni par l'input type="date"
      params.from = filterFrom;  // déjà au format YYYY-MM-DD
      params.to = filterTo;      // déjà au format YYYY-MM-DD
      
    }
    
    // Récupérer le classement agrégé pour l'affichage
    const res = await axios.get(`${BACKEND_URL}/api/ranking`, { params });
    
    // Récupérer les données brutes pour les statistiques
    const resRaw = await axios.get(`${BACKEND_URL}/api/ranking?raw=true`, { params });
    
    // Vérifier si res.data est un tableau
    const rankingData = Array.isArray(res.data) ? res.data : [];
    const rawData = Array.isArray(resRaw.data) ? resRaw.data : [];
    
    setGlobalRanking(rankingData);
    
    // Mettre à jour les stats basées sur les données brutes
    setTotalEntries(rawData.length);
    const uniquePseudos = new Set(rawData.map(entry => entry.pseudo));
    setUniquePlayers(uniquePseudos.size);
  } catch (err) {
    console.error("Erreur lors du filtrage:", err);
    setGlobalRanking([]);
    setTotalEntries(0);
    setUniquePlayers(0);
  } finally {
    setIsLoading(false);
  }
};

  // Fonction helper pour formater les dates au format attendu par le backend
  const formatDateForBackend = (date) => {
    try {
      const day = String(date.getDate()).padStart(2, '0');
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const year = String(date.getFullYear()).substring(2); // Prendre seulement les 2 derniers chiffres
      
      const formattedDate = `${day}-${month}-${year}`;
      
      return formattedDate;
    } catch (error) {
      console.error("Erreur de formatage pour backend:", error);
      return "";
    }
  };

  // Réinitialiser les filtres
  const handleResetFilters = () => {
    setFilterMonth('');
    setFilterYear('');
    setFilterFrom('');
    setFilterTo('');
    setFilterType('monthly');
    fetchGlobalRanking();
  };

  // Pagination
  const indexOfLastEntry = currentPage * entriesPerPage;
  const indexOfFirstEntry = indexOfLastEntry - entriesPerPage;
  const currentEntries = globalRanking.slice(indexOfFirstEntry, indexOfLastEntry);
  const totalPages = Math.ceil(globalRanking.length / entriesPerPage);

  const handlePageChange = (pageNumber) => {
    if (pageNumber > 0 && pageNumber <= totalPages) {
      setCurrentPage(pageNumber);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Générer les années pour le dropdown
  const currentYear = new Date().getFullYear();
  const years = Array.from({ length: 6 }, (_, i) => currentYear - i);

  // Remplacer votre fonction formatDate par celle-ci :
const formatDate = (dateString) => {
  // En cas d'absence de date
  if (!dateString) {
    return "Date inconnue";
  }
  
  // Traitement spécifique selon le format
  try {
    // Si la chaîne a le format "JJ-MM-AA"
    if (typeof dateString === 'string' && /^\d{2}-\d{2}-\d{2}$/.test(dateString)) {
      const [day, month, yearShort] = dateString.split('-');
      
      // Table de correspondance des mois en français
      const monthNames = [
        'janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin',
        'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'
      ];
      
      // Calculer le mois (0-indexed)
      const monthIndex = parseInt(month, 10) - 1;
      if (monthIndex < 0 || monthIndex > 11) {
        return dateString; // Retourner la date originale si le mois est invalide
      }
      
      const monthName = monthNames[monthIndex];
      const fullYear = 2000 + parseInt(yearShort, 10); // Ajouter 2000 à l'année à 2 chiffres
      
      return `${parseInt(day, 10)} ${monthName} ${fullYear}`;
    } 
    // Autres formats de date possibles
    else {
      return String(dateString);
    }
  } catch (error) {
    console.error("Erreur de formatage de date:", error);
    return String(dateString); // En cas d'erreur, retourner la chaîne d'origine
  }
};

  return (
    <div className="ranking-view tw:mx-auto tw:w-full tw:max-w-[1100px] tw:px-6 tw:py-8 tw:max-[601px]:flex tw:max-[601px]:flex-col tw:max-[601px]:px-3 tw:max-[601px]:py-3 tw:print:max-w-full tw:print:p-0">
      {/* Header section avec le slogan */}
      <div className="tw:mb-10 tw:shrink-0 tw:text-center tw:max-[601px]:mb-3 tw:print:hidden">
        <h1 className="tw:m-0 tw:mb-2 tw:inline-block tw:bg-[linear-gradient(135deg,#007bff,#6610f2)] tw:bg-clip-text tw:text-[2.5rem] tw:font-bold tw:text-transparent tw:dark:bg-none tw:dark:text-ink-dark tw:max-[769px]:text-[2rem] tw:max-[577px]:text-[1.75rem] tw:phone-short:mb-0 tw:phone-short:text-2xl">Classement Général</h1>
        <p className="tw:mx-auto tw:my-0 tw:max-w-[600px] tw:p-3 tw:text-[1.1rem] tw:italic tw:opacity-85 tw:max-[577px]:text-[0.95rem] tw:phone-short:p-0 tw:phone-short:text-sm tw:max-[601px]:compact:hidden">
          Le classement est là... Mais le <span className="tw:font-semibold tw:text-brand tw:dark:text-ranking-neon">vrai challenge</span>, c'est d'y rester
          <span className="tw:ml-1 tw:inline-block tw:align-middle tw:text-[1.2em]">🏆</span>
        </p>
      </div>
      
      {/* Section de filtres collapsible */}
      <Collapsible.Root 
        open={showFilters} 
        onOpenChange={setShowFilters}
        className={cn(cardClass, 'tw:mb-8 tw:shrink-0 tw:overflow-hidden tw:max-[601px]:mb-3 tw:print:hidden')}
      >
        <div className="tw:flex tw:items-center tw:justify-between tw:px-2 tw:max-[577px]:flex-col tw:max-[577px]:gap-1 tw:max-[577px]:pb-2">
          <Collapsible.Trigger asChild>
            <button className="tw:flex tw:cursor-pointer tw:items-center tw:border-0 tw:bg-transparent tw:p-4 tw:text-base tw:font-medium tw:text-inherit tw:transition-opacity tw:hover:opacity-85 tw:max-[577px]:p-2">
              <span className="tw:mr-3 tw:flex">
                <MagnifyingGlassIcon />
              </span>
              Filtrer le classement
              <span className={cn('tw:ml-3 tw:flex tw:transition-transform tw:duration-300', showFilters && 'tw:rotate-180')}>
                <ChevronDownIcon />
              </span>
            </button>
          </Collapsible.Trigger>
          
          <div className="tw:flex tw:gap-6 tw:text-[0.9rem] tw:opacity-85 tw:max-[769px]:flex-wrap tw:max-[769px]:justify-center tw:max-[577px]:gap-3 tw:max-[577px]:text-xs">
            <div className={statClass}>
              <CaretSortIcon />
              <span>Entrées: <span className={statValueClass}>{totalEntries}</span></span>
            </div>
            <div className={statClass}>
              <StarFilledIcon />
              <span>Joueurs: <span className={statValueClass}>{uniquePlayers}</span></span>
            </div>
            <div className={statClass}>
              <ClockIcon />
              <span>Au {statsDate}</span>
            </div>
          </div>
        </div>
        
        <Collapsible.Content className="tw:overflow-hidden tw:px-4 tw:pb-6 tw:animate-slide-down">
          <Tabs.Root 
            defaultValue="monthly" 
            value={filterType}
            onValueChange={setFilterType}
            className="tw:w-full"
          >
            <Tabs.List className="tw:mb-6 tw:flex tw:flex-wrap tw:gap-4 tw:border-0 tw:border-b tw:border-solid tw:border-black/10 tw:dark:border-white/10 tw:max-[577px]:gap-1">
              <Tabs.Trigger value="monthly" className={filterTabClass}>
                <span className="tw:mr-2 tw:flex"><CalendarIcon /></span>
                Par mois
              </Tabs.Trigger>
              <Tabs.Trigger value="dateRange" className={filterTabClass}>
                <span className="tw:mr-2 tw:flex"><ClockIcon /></span>
                Plage de dates
              </Tabs.Trigger>
            </Tabs.List>
            
            <Tabs.Content value="monthly" className="tw:pt-2">
              <form onSubmit={handleFilterRanking} className="tw:m-0 tw:w-full">
                <div className={formRowClass}>
                  <div className={formGroupClass}>
                    <label className={labelClass} htmlFor="month-select">Mois</label>
                    <select
                      id="month-select"
                      className={fieldClass}
                      value={filterMonth}
                      onChange={(e) => setFilterMonth(e.target.value)}
                    >
                      <option value="">-- Sélectionnez --</option>
                      <option value="1">Janvier</option>
                      <option value="2">Février</option>
                      <option value="3">Mars</option>
                      <option value="4">Avril</option>
                      <option value="5">Mai</option>
                      <option value="6">Juin</option>
                      <option value="7">Juillet</option>
                      <option value="8">Août</option>
                      <option value="9">Septembre</option>
                      <option value="10">Octobre</option>
                      <option value="11">Novembre</option>
                      <option value="12">Décembre</option>
                    </select>
                  </div>
                  
                  <div className={formGroupClass}>
                    <label className={labelClass} htmlFor="year-select">Année</label>
                    <select
                      id="year-select"
                      className={fieldClass}
                      value={filterYear}
                      onChange={(e) => setFilterYear(e.target.value)}
                    >
                      <option value="">-- Sélectionnez --</option>
                      {years.map(year => (
                        <option key={year} value={year}>{year}</option>
                      ))}
                    </select>
                  </div>
                </div>
                
                <div className="tw:flex tw:gap-4">
                  <Button 
                    type="submit" 
                    disabled={!filterMonth || !filterYear}
                  >
                    Appliquer
                  </Button>
                  <Button 
                    variant="outline"
                    onClick={handleResetFilters}
                  >
                    Réinitialiser
                  </Button>
                </div>
              </form>
            </Tabs.Content>
            
            <Tabs.Content value="dateRange" className="tw:pt-2">
              <form onSubmit={handleFilterRanking} className="tw:m-0 tw:w-full">
                <div className={formRowClass}>
                  <div className={formGroupClass}>
                    <label className={labelClass} htmlFor="date-from">Du</label>
                    <input
                      id="date-from"
                      type="date"
                      className={fieldClass}
                      value={filterFrom}
                      onChange={(e) => setFilterFrom(e.target.value)}
                    />
                  </div>
                  
                  <div className={formGroupClass}>
                    <label className={labelClass} htmlFor="date-to">Au</label>
                    <input
                      id="date-to"
                      type="date"
                      className={fieldClass}
                      value={filterTo}
                      onChange={(e) => setFilterTo(e.target.value)}
                    />
                  </div>
                </div>
                
                <div className="tw:flex tw:gap-4">
                  <Button 
                    type="submit" 
                    disabled={!filterFrom || !filterTo}
                  >
                    Appliquer
                  </Button>
                  <Button 
                    variant="outline"
                    onClick={handleResetFilters}
                  >
                    Réinitialiser
                  </Button>
                </div>
              </form>
            </Tabs.Content>
          </Tabs.Root>
        </Collapsible.Content>
      </Collapsible.Root>
      
     
      {/* Affichage du classement */}
      {isLoading ? (
        <div className="tw:flex tw:flex-col tw:items-center tw:justify-center tw:gap-4 tw:py-12">
          <div className="tw:size-10 tw:animate-spin tw:rounded-full tw:border-3 tw:border-solid tw:border-black/10 tw:border-t-brand tw:dark:border-white/10 tw:dark:border-t-ranking-neon"></div>
          <p className="tw:m-0">Chargement du classement...</p>
        </div>
      ) : globalRanking.length === 0 ? (
        <div className={cn(cardClass, 'tw:flex tw:flex-col tw:items-center tw:justify-center tw:px-8 tw:py-16 tw:text-center tw:max-[601px]:py-8')}>
          <div className="tw:mb-6 tw:text-[4rem] tw:opacity-70">🏅</div>
          <h2 className="tw:m-0 tw:text-[clamp(1.5rem,1.325rem+0.9vw,2rem)] tw:font-medium">Aucune entrée trouvée</h2>
          <p className="tw:mt-2 tw:mb-0 tw:opacity-70">
            Aucun résultat ne correspond à votre recherche ou le classement est vide
          </p>
        </div>
      ) : (
        <>
          {/* La clé ramène la liste en haut à chaque changement de page */}
          <div key={currentPage} className={cn(cardClass, 'tw:mb-8 tw:overflow-x-auto tw:p-2 tw:max-[601px]:mb-0 tw:max-[601px]:min-h-32 tw:max-[601px]:overflow-y-auto tw:max-[601px]:py-0 tw:print:bg-transparent tw:print:shadow-none')}>
            <table className="tw:w-full tw:table-fixed tw:border-collapse">
              <thead>
                <tr>
                  <th className={cn(headCellClass, 'tw:w-[18%] tw:text-center tw:max-[577px]:w-14')}>Rang</th>
                  <th className={cn(headCellClass, 'tw:w-[52%] tw:max-[577px]:w-auto')}>Pseudo</th>
                  <th className={cn(headCellClass, 'tw:max-[577px]:w-[6.5rem]')}>Score</th>
                </tr>
              </thead>
              <tbody>
                {currentEntries.map((entry, index) => {
                  const actualRank = indexOfFirstEntry + index + 1;
                  
                  return (
                    <tr key={index} className={cn('tw:hover:bg-black/[0.02] tw:dark:hover:bg-white/5', podiumClasses[actualRank - 1])}>
                      <td className={cellClass}>
                        {actualRank <= 3 ? (
                          <div className={medalClass}>
                            {actualRank === 1 ? '🥇' : actualRank === 2 ? '🥈' : '🥉'}
                          </div>
                        ) : (
                          <div className="tw:flex tw:items-center tw:justify-center tw:text-[#666] tw:opacity-80 tw:dark:text-[#aaa]">
                            <span className="tw:flex tw:size-7 tw:items-center tw:justify-center tw:rounded-full tw:bg-[linear-gradient(135deg,#f0f0f0,#e0e0e0)] tw:text-[0.9rem] tw:font-semibold tw:text-[#555] tw:shadow-[0_2px_4px_rgb(0_0_0/0.1)] tw:transition-transform tw:hover:-translate-y-0.5 tw:dark:bg-[linear-gradient(135deg,#3a3a45,#2a2a35)] tw:dark:text-[#ccc]">{actualRank}</span>
                          </div>
                        )}
                      </td>
                      <td className={cellClass}>{entry.pseudo}</td>
                      <td className={cellClass}>
                        <Tooltip.Provider>
                          <Tooltip.Root>
                            <Tooltip.Trigger asChild>
                              <span className="tw:cursor-help tw:rounded tw:bg-brand/10 tw:px-2 tw:py-1 tw:font-semibold tw:text-brand tw:dark:bg-ranking-neon/20 tw:dark:text-ranking-neon">{entry.score}</span>
                            </Tooltip.Trigger>
                            <Tooltip.Portal>
                              <Tooltip.Content className="tw:z-[1102] tw:max-w-[300px] tw:rounded tw:bg-[#333] tw:px-3 tw:py-2 tw:text-[0.85rem] tw:text-white tw:shadow-lg" side="top">
                                Score obtenu par {entry.pseudo}
                                <Tooltip.Arrow className="tw:fill-[#333]" />
                              </Tooltip.Content>
                            </Tooltip.Portal>
                          </Tooltip.Root>
                        </Tooltip.Provider>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          
          {/* Pagination */}
          {totalPages > 1 && (
            <div className="tw:mt-8 tw:flex tw:shrink-0 tw:items-center tw:justify-center tw:gap-2 tw:max-[601px]:mt-3 tw:print:hidden">
              <button 
                type="button"
                className={pageNavClass}
                onClick={() => handlePageChange(currentPage - 1)}
                disabled={currentPage === 1}
              >
                <ChevronLeftIcon />
              </button>
              
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                let pageNum;
                if (totalPages <= 5) {
                  pageNum = i + 1;
                } else if (currentPage <= 3) {
                  pageNum = i + 1;
                } else if (currentPage >= totalPages - 2) {
                  pageNum = totalPages - 4 + i;
                } else {
                  pageNum = currentPage - 2 + i;
                }
                
                return (
                  <button
                    key={i}
                    type="button"
                    className={cn(pageButtonClass, pageNumberClass, currentPage === pageNum ? pageActiveClass : pageIdleClass)}
                    onClick={() => handlePageChange(pageNum)}
                  >
                    {pageNum}
                  </button>
                );
              })}
              
              <button 
                type="button"
                className={pageNavClass}
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={currentPage === totalPages}
              >
                <ChevronRightIcon />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default PublicRanking;