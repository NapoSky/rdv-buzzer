import type { Players, RankingEntry, RoomOptions } from '../../../types/game';
// src/components/AdminPanel.js
import React, { useState, useEffect, useContext } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { AdminAuthContext } from '../../../contexts/AdminAuthContext';
import * as Tabs from '@radix-ui/react-tabs';
import * as Dialog from '@radix-ui/react-dialog';
import * as AlertDialog from '@radix-ui/react-alert-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import * as Tooltip from '@radix-ui/react-tooltip';
import Button from '../../ui/Button';
import { cardClass } from '../../ui/Card';
import { Field, Input, inputClass } from '../../ui/Field';
import Modal from '../../ui/Modal';
import { cn } from '../../ui/cn';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL;
const APP_SECRET = import.meta.env.VITE_APP_SECRET;

const tabClass = 'tw:cursor-pointer tw:rounded-t-lg tw:border-0 tw:border-b-[3px] tw:border-solid tw:border-transparent tw:bg-transparent tw:px-6 tw:py-3 tw:text-base tw:font-semibold tw:text-inherit tw:transition tw:hover:bg-[rgb(var(--brand-rgb)/0.05)] tw:data-[state=active]:border-brand tw:max-[577px]:px-3';
const headCellClass = 'tw:border-0 tw:border-b tw:border-solid tw:border-black/5 tw:bg-black/[0.02] tw:px-4 tw:py-3 tw:text-left tw:font-semibold tw:dark:border-white/5 tw:dark:bg-white/5 tw:max-[577px]:px-2';
const cellClass = 'tw:border-0 tw:border-b tw:border-solid tw:border-black/5 tw:px-4 tw:py-3 tw:dark:border-white/5 tw:max-[577px]:px-2';
const badgeClass = 'tw:inline-block tw:rounded tw:px-2 tw:py-1 tw:text-[0.85rem] tw:font-medium';
const categoryClass = cn(cardClass, 'tw:min-w-[300px] tw:p-5 tw:max-[769px]:w-full tw:max-[769px]:min-w-0');
const categoryTitleClass = 'tw:m-0 tw:mb-4 tw:text-base tw:font-semibold';
const actionClass = 'tw:group tw:flex tw:w-full tw:cursor-pointer tw:items-center tw:rounded-control tw:border tw:border-solid tw:border-black/10 tw:bg-white tw:px-5 tw:py-3.5 tw:text-base tw:font-semibold tw:text-ink tw:shadow-sm tw:transition tw:hover:-translate-y-0.5 tw:hover:shadow-md tw:active:translate-y-0 tw:dark:border-white/5 tw:dark:bg-[rgb(60_60_70/0.4)] tw:dark:text-ink-dark tw:max-[577px]:px-3';
const actionIconClass = 'tw:mr-3 tw:shrink-0 tw:text-[1.2rem]';
const tooltipClass = 'tw:z-[1102] tw:max-w-[300px] tw:rounded-md tw:bg-[#333] tw:px-3 tw:py-2 tw:text-[0.85rem] tw:leading-snug tw:text-white tw:shadow-lg';
const menuItemClass = 'tw:flex tw:cursor-pointer tw:select-none tw:items-center tw:gap-3 tw:rounded-md tw:px-4 tw:py-3 tw:outline-none tw:data-[highlighted]:bg-black/5 tw:dark:text-ink-dark tw:dark:data-[highlighted]:bg-white/5';
const resultClass = 'tw:mb-3 tw:rounded-lg tw:p-3 tw:text-center tw:font-medium';
const resultSuccessClass = 'tw:bg-success/10 tw:text-success';
const resultErrorClass = 'tw:bg-danger/10 tw:text-danger';

// Contenu des confirmations : même habillage que `Modal`, avec la sémantique d'AlertDialog
function ConfirmContent({ title, description, className, children }: React.PropsWithChildren<{
  title: React.ReactNode;
  description: React.ReactNode;
  className?: string;
}>) {
  return (
    <AlertDialog.Portal>
      <AlertDialog.Overlay className="tw:fixed tw:inset-0 tw:z-[1102] tw:bg-black/50 tw:animate-fade-in" />
      <AlertDialog.Content className={cn('tw:fixed tw:top-1/2 tw:left-1/2 tw:z-[1103] tw:flex tw:max-h-[90dvh] tw:w-[calc(100%-2rem)] tw:max-w-lg tw:-translate-x-1/2 tw:-translate-y-1/2 tw:flex-col tw:overflow-hidden tw:rounded-card tw:bg-white tw:text-ink tw:shadow-2xl tw:outline-none tw:animate-fade-in tw:dark:bg-surface-dark tw:dark:text-ink-dark', className)}>
        <div className="tw:border-0 tw:border-b tw:border-solid tw:border-line tw:px-5 tw:py-3 tw:dark:border-line-dark">
          <AlertDialog.Title className="tw:m-0 tw:text-lg tw:font-semibold">{title}</AlertDialog.Title>
        </div>
        <div className="tw:min-h-0 tw:overflow-y-auto tw:px-5 tw:py-4 tw:break-words">
          <AlertDialog.Description className="tw:m-0">{description}</AlertDialog.Description>
        </div>
        <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2 tw:border-0 tw:border-t tw:border-solid tw:border-line tw:px-5 tw:py-3 tw:dark:border-line-dark">
          {children}
        </div>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  );
}

function AdminPanel() {
  const [sessions, setSessions] = useState<Record<string, { paused: boolean; players: Players; options?: RoomOptions }>>({});
  const navigate = useNavigate();
  const { isFullAdmin } = useContext(AdminAuthContext);

  useEffect(() => {
    const adminAuth = localStorage.getItem("localAdminAuthenticated") === "true";
    if (!adminAuth) {
      navigate('/');
    }
  }, [navigate]);

  useEffect(() => {
    fetchSessions();
  }, []);

  const fetchSessions = async () => {
    try {
      const res = await axios.get(`${BACKEND_URL}/api/admin/sessions`, {
        headers: { Authorization: `Bearer ${APP_SECRET}` }
      });
      setSessions(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="tw:relative tw:p-[clamp(1rem,5vw,2rem)]">
      <AdminPanelContent 
        sessions={sessions} 
        fetchSessions={fetchSessions}
        isFullAdmin={isFullAdmin}
      />
    </div>
  );
}

function AdminPanelContent({ sessions, fetchSessions, isFullAdmin }: { sessions: Record<string, { paused: boolean; players: Players; options?: RoomOptions }>; fetchSessions: () => Promise<void>; isFullAdmin: () => boolean }) {
  // Récupérer directement du contexte si nécessaire
  const navigate = useNavigate();
  const [expandedSessions, setExpandedSessions] = useState({});
  const [rankingList, setRankingList] = useState<RankingEntry[]>([]);
  
  // États pour les dialogs Radix UI
  const [selectedPseudo, setSelectedPseudo] = useState("");
  const [selectedEntry, setSelectedEntry] = useState<number | null>(null);
  const [newScore, setNewScore] = useState("");
  const [modalAction, setModalAction] = useState("");
  const [operationResult, setOperationResult] = useState(null);
  const [selectedRoomCode, setSelectedRoomCode] = useState("");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [modifyDialogOpen, setModifyDialogOpen] = useState(false);

  // Fetch ranking data
  const fetchRanking = async () => {
    try {
      const res = await axios.get(`${BACKEND_URL}/api/ranking?raw=true`, {
        headers: { Authorization: `Bearer ${APP_SECRET}` }
      });
      setRankingList(res.data);
    } catch (error) {
      console.error(error);
    }
  };

  useEffect(() => {
    // Charger les données du classement au démarrage
    fetchRanking();
  }, []);

  const handleRejoin = (roomCode) => {
    navigate(`/admin-room?roomCode=${roomCode}&forceOwnership=true`);
  };

  const toggleSessionDetails = (roomCode) => {
    setExpandedSessions(prev => ({
      ...prev,
      [roomCode]: !prev[roomCode]
    }));
  };

  // Actions de gestion du classement
  const handleDeletePseudo = async () => {
    try {
      const res = await axios.post(`${BACKEND_URL}/api/ranking/deletePseudo`, 
        { pseudo: selectedPseudo }, {
        headers: { Authorization: `Bearer ${APP_SECRET}` }
      });
      
      // Afficher le résultat
      setOperationResult({
        success: res.data.success,
        message: res.data.success 
          ? `Pseudo "${selectedPseudo}" supprimé avec toutes ses entrées.` 
          : res.data.error
      });
      
      // Pas besoin de fermer manuellement le dialogue parent
      // Cela sera géré par onOpenChange dans le dialogue de résultat
    } catch (err) {
      console.error(err);
      setOperationResult({
        success: false,
        message: "Une erreur est survenue lors de la suppression."
      });
    }
  };

  const handleModifyEntry = async () => {
    try {
      const payload = { 
        pseudo: selectedPseudo, 
        entryIndex: selectedEntry, 
        score: newScore 
      };
      
      const res = await axios.post(`${BACKEND_URL}/api/ranking/modifyEntry`, payload, {
        headers: { Authorization: `Bearer ${APP_SECRET}` }
      });
      
      // Afficher le résultat
      setOperationResult({
        success: res.data.success,
        message: res.data.success 
          ? `Entrée pour "${selectedPseudo}" modifiée avec succès.` 
          : res.data.error
      });
      
      // Pas besoin de fermer manuellement le dialogue parent
      // Cela sera géré par onOpenChange dans le dialogue de résultat
    } catch (err) {
      console.error(err);
      setOperationResult({
        success: false,
        message: "Une erreur est survenue lors de la modification."
      });
    }
  };

  const handlePurgeRanking = async () => {
    try {
      const res = await axios.post(`${BACKEND_URL}/api/ranking/purge`, {}, {
        headers: { Authorization: `Bearer ${APP_SECRET}` }
      });
      
      setOperationResult({
        success: res.data.success,
        message: res.data.success 
          ? "Le classement a été purgé." 
          : res.data.error
      });
    } catch (err) {
      console.error(err);
      setOperationResult({
        success: false,
        message: "Une erreur est survenue lors de la purge."
      });
    }
  };

  const handleCloseRoom = async (roomCodeToClose) => {
    const roomCode = roomCodeToClose || selectedRoomCode;
    // La fenêtre de résultat détaille la fermeture d'après cette action
    setModalAction("closeRoom");
    try {
      // NOUVEAU : Récupérer l'option saveRoom de la session avant fermeture
      const session = sessions[roomCode];
      const saveRequested = session?.options?.saveRoom ?? true; // Par défaut true si inconnu
      
      const res = await axios.post(`${BACKEND_URL}/api/admin/closeRoom`, 
        { roomCode: roomCode }, {
        headers: { Authorization: `Bearer ${APP_SECRET}` }
      });
      
      setOperationResult({
        success: res.data.success,
        roomClosed: res.data.success,
        dataSaved: res.data.dataSaved,
        saveRequested: saveRequested, // AJOUTER l'intention
        roomCode: roomCode
      });
      
      if (res.data.success) {
        await fetchSessions();
      }
    } catch (err) {
      console.error(err);
      setOperationResult({
        success: false,
        roomClosed: false,
        dataSaved: false,
        saveRequested: true, // Par défaut, on suppose que l'intention était de sauvegarder
        roomCode: roomCode
      });
    }
  };

  // Fonction pour gérer la fermeture du dialogue de résultat
  const handleResultDialogClose = () => {
    // Nettoyer les états
    setOperationResult(null);
    
    // Fermer les dialogues parents selon l'action
    if (operationResult && operationResult.success) {
      fetchRanking();
      if (modalAction === 'closeRoom') {
        fetchSessions();
      }
      
      // Fermer les dialogues APRÈS confirmation
      if (modalAction === 'deletePseudo') {
        setDeleteDialogOpen(false);
      } else if (modalAction === 'modifyEntry') {
        setModifyDialogOpen(false);
      }
    }
    
    // Réinitialiser les états
    setSelectedPseudo("");
    setSelectedEntry(null);
    setNewScore("");
    setModalAction("");
  };

  // Préparer les données pour un Dialog
  const openDeletePseudoDialog = () => {
    setModalAction("deletePseudo");
    fetchRanking();
  };

  const openCloseRoomDialog = (roomCode) => {
    setSelectedRoomCode(roomCode);
    setModalAction("closeRoom");
  };

  // Ajouter cette fonction pour exporter le classement
  const exportRanking = () => {
    // Vérifier si des données sont disponibles
    if (rankingList.length === 0) {
      fetchRanking();
      setTimeout(() => performExport(), 500); // Tentative après court délai
      return;
    }
    
    performExport();
  };

  const performExport = () => {
    try {
      // Convertir les données en CSV
      const csvContent = "data:text/csv;charset=utf-8," + 
        "Pseudo,Score,Date\n" + 
        rankingList.map(item => 
          `"${item.pseudo}",${item.score},"${item.timestamp || ''}"`
        ).join("\n");
      
      // Créer un lien de téléchargement
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement("a");
      link.setAttribute("href", encodedUri);
      link.setAttribute("download", `ranking_export_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      
      // Déclencher le téléchargement
      link.click();
      document.body.removeChild(link);
    } catch (error) {
      console.error("Échec de l'exportation", error);
      setOperationResult({
        success: false,
        message: "Une erreur est survenue lors de l'exportation des données."
      });
    }
  };

  return (
    <div className="tw:mx-auto tw:flex tw:max-w-[1200px] tw:flex-col tw:gap-8">
      <h1 className="tw:m-0 tw:mb-6 tw:text-[clamp(1.8rem,3vw,2.4rem)] tw:font-bold tw:tracking-[-0.02em]">Panneau d'administration</h1>
      
      <Tabs.Root defaultValue="sessions" className="tw:w-full">
        <Tabs.List className="tw:mb-8 tw:flex tw:gap-2 tw:pb-2" aria-label="Gérer votre espace administrateur">
          <Tabs.Trigger className={tabClass} value="sessions">Sessions en cours</Tabs.Trigger>
          {isFullAdmin && isFullAdmin() && (
            <Tabs.Trigger className={tabClass} value="ranking">Gestion du classement</Tabs.Trigger>
          )}
        </Tabs.List>
        
        <Tabs.Content className="tw:animate-fade-in" value="sessions">
          {Object.keys(sessions).length === 0 ? (
            <div className={cn(cardClass, 'tw:p-12 tw:text-center tw:max-[577px]:p-6')}>
              <p className="tw:m-0">Aucune session active</p>
              <div className="tw:my-4 tw:text-[4rem] tw:opacity-50">🔍</div>
            </div>
          ) : (
            <ul className="tw:m-0 tw:flex tw:list-none tw:flex-col tw:gap-6 tw:p-0">
              {Object.entries(sessions).map(([roomCode, roomData]) => (
                <li key={roomCode} className={cn(cardClass, 'tw:p-6 tw:transition tw:hover:-translate-y-1 tw:max-[577px]:p-4')}>
                  <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-4 tw:max-[769px]:flex-col tw:max-[769px]:items-start">
                    <h3 
                      className="tw:m-0 tw:cursor-pointer tw:rounded-md tw:px-2 tw:py-1 tw:text-[1.4rem] tw:font-semibold tw:transition tw:hover:translate-x-1 tw:hover:bg-brand tw:hover:text-white" 
                      onClick={() => navigate(`/room/${roomCode}/analytics`)}
                      title="Cliquer pour voir les analytics"
                    >
                      Salle : {roomCode} 📊
                    </h3>
                    <div className="tw:flex tw:flex-wrap tw:gap-3 tw:max-[769px]:w-full tw:max-[769px]:justify-between tw:max-[577px]:flex-col">
                      <Button
                        size="lg"
                        onClick={() => handleRejoin(roomCode)}
                      >
                        <span>👑</span>
                        Rejoindre
                      </Button>
                      
                      {isFullAdmin && isFullAdmin() && (
                        <AlertDialog.Root>
                          <AlertDialog.Trigger asChild>
                            <Button variant="danger" size="lg">
                              <span>🔒</span>
                              Fermer
                            </Button>
                          </AlertDialog.Trigger>
                          <ConfirmContent
                            title="Fermeture de salle"
                            description={<>
                              Êtes-vous sûr de vouloir fermer la salle "{roomCode}" ?
                              Cette action est irréversible.
                            </>}
                          >
                            <AlertDialog.Cancel asChild>
                              <Button variant="secondary">Annuler</Button>
                            </AlertDialog.Cancel>
                            <AlertDialog.Action asChild>
                              <Button
                                variant="danger"
                                onClick={() => {
                                  setSelectedRoomCode(roomCode);
                                  handleCloseRoom(roomCode);
                                }}
                              >
                                Fermer la salle
                              </Button>
                            </AlertDialog.Action>
                          </ConfirmContent>
                        </AlertDialog.Root>
                      )}
                      
                      <Button
                        variant="secondary"
                        size="lg"
                        onClick={() => toggleSessionDetails(roomCode)}
                      >
                        {expandedSessions[roomCode] ? 'Masquer' : 'Détails'}
                      </Button>
                    </div>
                  </div>
                  
                  {expandedSessions[roomCode] && (
                    <div className="tw:mt-6 tw:border-0 tw:border-t tw:border-solid tw:border-black/5 tw:pt-6 tw:animate-fade-in tw:dark:border-white/10">
                      <div className="tw:mb-4 tw:flex tw:items-center tw:font-medium">
                        <span className={cn('tw:mr-2 tw:size-2.5 tw:rounded-full', roomData.paused
                          ? 'tw:bg-warning tw:shadow-[0_0_8px_rgb(255_193_7/0.6)]'
                          : 'tw:bg-success tw:shadow-[0_0_8px_rgb(40_167_69/0.6)]')}></span>
                        <span>État de la salle : {roomData.paused ? 'En pause' : 'Active'}</span>
                      </div>
                      
                      <h4 className="tw:m-0 tw:text-xl tw:font-medium">Joueurs connectés</h4>
                      <div className="tw:mt-4 tw:overflow-x-auto tw:rounded-lg tw:shadow-[0_2px_8px_rgb(0_0_0/0.05)]">
                        <table className="tw:w-full tw:border-collapse tw:text-[0.95rem] tw:max-[577px]:text-[0.85rem]">
                          <thead>
                            <tr>
                              <th className={headCellClass}>Pseudo</th>
                              <th className={headCellClass}>Score</th>
                              <th className={headCellClass}>Buzzé</th>
                              <th className={headCellClass}>État</th>
                            </tr>
                          </thead>
                          <tbody>
                            {Object.entries(roomData.players)
                              .filter(([playerId, playerData]) => playerData.pseudo !== 'Admin')
                              .map(([playerId, playerData]) => (
                                <tr key={playerId} className="tw:[&:last-child>td]:border-b-0">
                                  <td className={cellClass}>{playerData.pseudo}</td>
                                  <td className={cellClass}>{playerData.score}</td>
                                  <td className={cellClass}>
                                    <span className={cn('tw:inline-block tw:rounded tw:p-1 tw:font-medium', playerData.buzzed && 'tw:text-[#fd7e14]')}>
                                      {playerData.buzzed ? '🔔' : '—'}
                                    </span>
                                  </td>
                                  <td className={cellClass}>
                                    <span className={cn(badgeClass, playerData.disconnected
                                      ? 'tw:bg-warning/15 tw:text-warning-strong tw:dark:bg-warning/20 tw:dark:text-[#ffda6a]'
                                      : 'tw:bg-success/15 tw:text-success tw:dark:bg-success/20 tw:dark:text-[#5bd778]')}>
                                      {playerData.disconnected ? 'Déconnecté' : 'Connecté'}
                                    </span>
                                  </td>
                                </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Tabs.Content>
        
        {isFullAdmin && isFullAdmin() && (
          <Tabs.Content className="tw:animate-fade-in" value="ranking">
            <div className="tw:flex tw:flex-col tw:gap-6">
            <div className="tw:flex tw:items-center tw:gap-3 tw:rounded-lg tw:border-0 tw:border-l-4 tw:border-solid tw:border-warning tw:bg-warning/10 tw:p-4 tw:dark:bg-warning/5">
              <span className="tw:text-2xl">⚠️</span>
              <span>Ces actions sont irréversibles et affectent le classement global.</span>
            </div>
            
            <div className="tw:mt-8 tw:flex tw:flex-wrap tw:gap-4 tw:max-[769px]:flex-col">
              <Tooltip.Provider delayDuration={300}>
                <div className="tw:mb-6 tw:flex tw:flex-wrap tw:gap-8 tw:max-[769px]:w-full tw:max-[769px]:flex-col">
                  <div className={categoryClass}>
                    <h3 className={categoryTitleClass}>Actions courantes</h3>
                    <div className="tw:flex tw:flex-col tw:gap-3">
                      <Tooltip.Root>
                        <Tooltip.Trigger asChild>
                          <button 
                            type="button"
                            className={actionClass}
                            onClick={() => {
                              fetchRanking();
                              setModalAction("modifyEntry"); // Définir l'action ici aussi
                              setModifyDialogOpen(true);
                            }}
                          >
                            <span className={actionIconClass}>✏️</span>
                            <span className="tw:grow tw:text-left">Modifier une entrée</span>
                          </button>
                        </Tooltip.Trigger>
                        <Tooltip.Portal>
                          <Tooltip.Content className={tooltipClass} side="bottom">
                            <p className="tw:m-0">Modifier le score d'une entrée spécifique</p>
                            <Tooltip.Arrow className="tw:fill-[#333]" />
                          </Tooltip.Content>
                        </Tooltip.Portal>
                      </Tooltip.Root>
                      
                      <Tooltip.Root>
                        <Tooltip.Trigger asChild>
                          <button 
                            type="button"
                            className={actionClass}
                            onClick={() => {
                              fetchRanking();
                              setModalAction("deletePseudo"); // Définir l'action ici aussi
                              setDeleteDialogOpen(true);
                            }}
                          >
                            <span className={actionIconClass}>🗑️</span>
                            <span className="tw:grow tw:text-left">Supprimer un pseudo</span>
                          </button>
                        </Tooltip.Trigger>
                        <Tooltip.Portal>
                          <Tooltip.Content className={tooltipClass} side="bottom">
                            <p className="tw:m-0">Supprimer toutes les entrées associées à un pseudo</p>
                            <Tooltip.Arrow className="tw:fill-[#333]" />
                          </Tooltip.Content>
                        </Tooltip.Portal>
                      </Tooltip.Root>
                    </div>
                  </div>
                  
                  <div className={cn(categoryClass, 'tw:border-0 tw:border-l-4 tw:border-solid tw:border-danger')}>
                    <h3 className={categoryTitleClass}>Actions avancées</h3>
                    <DropdownMenu.Root>
                      <DropdownMenu.Trigger asChild>
                        <button type="button" className={actionClass}>
                          <span className={actionIconClass}>⚙️</span>
                          <span className="tw:grow tw:text-left">Actions administratives</span>
                          <span className="tw:ml-2 tw:text-[0.7rem] tw:opacity-60 tw:transition-transform tw:group-hover:translate-y-0.5">▼</span>
                        </button>
                      </DropdownMenu.Trigger>
                      <DropdownMenu.Portal>
                        <DropdownMenu.Content className="tw:z-[1102] tw:min-w-[220px] tw:rounded-[10px] tw:border tw:border-solid tw:border-black/10 tw:bg-white tw:p-2 tw:text-ink tw:shadow-[0_10px_25px_rgb(0_0_0/0.1)] tw:animate-fade-in tw:dark:border-white/10 tw:dark:bg-[#1e2942] tw:dark:text-ink-dark" sideOffset={5}>
                          <DropdownMenu.Item className={cn(menuItemClass, 'tw:text-warning')} onSelect={() => exportRanking()}>
                            <span className="tw:text-[1.1rem]">📊</span>
                            <span>Exporter les données</span>
                          </DropdownMenu.Item>
                          
                          <DropdownMenu.Separator className="tw:my-2 tw:h-px tw:bg-black/10 tw:dark:bg-white/10" />
                          
                          <DropdownMenu.Item className={cn(menuItemClass, 'tw:text-danger')} 
                            onSelect={() => {
                              setModalAction("purgeRanking"); // Ajouter cette action
                              // Afficher le dialogue de purge
                              const purgeButton = document.querySelector<HTMLElement>('.purge-trigger');
                              if (purgeButton) purgeButton.click();
                            }}
                          >
                            <span className="tw:text-[1.1rem]">💥</span>
                            <span>Purge du classement</span>
                          </DropdownMenu.Item>
                        </DropdownMenu.Content>
                      </DropdownMenu.Portal>
                    </DropdownMenu.Root>
                  </div>
                </div>
              </Tooltip.Provider>
              
              {/* Bouton caché pour déclencher la purge */}
              <AlertDialog.Root>
                <AlertDialog.Trigger asChild>
                  <button type="button" className="purge-trigger tw:hidden">Purge</button>
                </AlertDialog.Trigger>
                <ConfirmContent
                  className="tw:border-0 tw:border-l-4 tw:border-solid tw:border-danger"
                  title={<span className="tw:flex tw:items-center tw:gap-2 tw:text-danger">
                    <span>⚠️</span>
                    Purge du classement
                  </span>}
                  description={<>
                    Vous êtes sur le point de supprimer <strong>toutes les données</strong> du classement.
                    <br /><br />
                    Cette action est <strong>irréversible</strong> et ne peut pas être annulée.
                    <br /><br />
                    Êtes-vous absolument certain de vouloir continuer ?
                  </>}
                >
                  <AlertDialog.Cancel asChild>
                    <Button variant="secondary">Annuler</Button>
                  </AlertDialog.Cancel>
                  <AlertDialog.Action asChild>
                    <Button variant="danger" onClick={handlePurgeRanking}>
                      Confirmer la purge
                    </Button>
                  </AlertDialog.Action>
                </ConfirmContent>
              </AlertDialog.Root>
              
              {/* Dialogue pour supprimer un pseudo */}
              <Modal
                open={deleteDialogOpen}
                onClose={() => setDeleteDialogOpen(false)}
                title="Supprimer un pseudo"
                description="Choisissez le pseudo à supprimer. Cette action supprimera toutes les entrées associées à ce pseudo."
                footer={<>
                  <Dialog.Close asChild>
                    <Button variant="secondary">Annuler</Button>
                  </Dialog.Close>
                  <AlertDialog.Root>
                    <AlertDialog.Trigger asChild>
                      <Button variant="danger" disabled={!selectedPseudo}>
                        Supprimer
                      </Button>
                    </AlertDialog.Trigger>
                    <ConfirmContent
                      title="Confirmation de suppression"
                      description={<>Êtes-vous sûr de vouloir supprimer le pseudo "{selectedPseudo}" et toutes ses entrées ?</>}
                    >
                      <AlertDialog.Cancel asChild>
                        <Button variant="secondary">Annuler</Button>
                      </AlertDialog.Cancel>
                      <AlertDialog.Action asChild>
                        <Button variant="danger" onClick={handleDeletePseudo}>
                          Confirmer
                        </Button>
                      </AlertDialog.Action>
                    </ConfirmContent>
                  </AlertDialog.Root>
                </>}
              >
                <Field label="Pseudo" htmlFor="pseudo-select">
                  <select 
                    id="pseudo-select"
                    className={inputClass}
                    value={selectedPseudo}
                    onChange={(e) => setSelectedPseudo(e.target.value)}
                  >
                    <option value="" disabled>-- Sélectionnez --</option>
                    {[...new Set(rankingList.map(item => item.pseudo))].map(pseudo => (
                      <option key={pseudo} value={pseudo}>{pseudo}</option>
                    ))}
                  </select>
                </Field>
              </Modal>

              {/* Dialogue pour modifier une entrée */}
              <Modal
                open={modifyDialogOpen}
                onClose={() => setModifyDialogOpen(false)}
                title="Modifier une entrée"
                description="Choisissez le pseudo et l'entrée à modifier. Vous pouvez également supprimer une entrée en laissant le champ de score vide."
                footer={<>
                  <Dialog.Close asChild>
                    <Button variant="secondary">Annuler</Button>
                  </Dialog.Close>
                  {selectedEntry !== null && (
                    <AlertDialog.Root>
                      <AlertDialog.Trigger asChild>
                        <Button>
                          {newScore === "" ? "Supprimer" : "Modifier"}
                        </Button>
                      </AlertDialog.Trigger>
                      <ConfirmContent
                        title="Confirmation"
                        description={newScore === "" 
                          ? `Êtes-vous sûr de vouloir supprimer l'entrée pour "${selectedPseudo}" ?`
                          : `Confirmez-vous la modification de l'entrée pour "${selectedPseudo}" avec le nouveau score : ${newScore} ?`
                        }
                      >
                        <AlertDialog.Cancel asChild>
                          <Button variant="secondary">Annuler</Button>
                        </AlertDialog.Cancel>
                        <AlertDialog.Action asChild>
                          <Button onClick={handleModifyEntry}>
                            Confirmer
                          </Button>
                        </AlertDialog.Action>
                      </ConfirmContent>
                    </AlertDialog.Root>
                  )}
                </>}
              >
                <Field label="Pseudo" htmlFor="pseudo-select">
                  <select 
                    id="pseudo-select"
                    className={inputClass}
                    value={selectedPseudo}
                    onChange={(e) => setSelectedPseudo(e.target.value)}
                  >
                    <option value="" disabled>-- Sélectionnez --</option>
                    {[...new Set(rankingList.map(item => item.pseudo))].map(pseudo => (
                      <option key={pseudo} value={pseudo}>{pseudo}</option>
                    ))}
                  </select>
                </Field>
                
                {selectedPseudo && (
                  <>
                    <Field label="Entrée" htmlFor="entry-select">
                      <select 
                        id="entry-select"
                        className={inputClass}
                        value={selectedEntry === null ? "" : selectedEntry}
                        onChange={(e) => setSelectedEntry(Number(e.target.value))}
                      >
                        <option value="" disabled>-- Sélectionnez une entrée --</option>
                        {rankingList
                          .filter(entry => entry.pseudo === selectedPseudo)
                          .map((entry, index) => (
                            <option key={index} value={index}>
                              Score : {entry.score} - {entry.timestamp || "Date Inconnue"}
                            </option>
                        ))}
                      </select>
                    </Field>
                    
                    {selectedEntry !== null && (
                      <Field label="Nouveau score (laisser vide pour supprimer)" htmlFor="score-input">
                        <Input 
                          id="score-input"
                          type="text" 
                          placeholder="Entrez le nouveau score" 
                          value={newScore}
                          onChange={(e) => setNewScore(e.target.value)}
                        />
                      </Field>
                    )}
                  </>
                )}
              </Modal>
            </div>
          </div>
        </Tabs.Content>
        )}
      </Tabs.Root>
      
      {/* Dialog pour afficher les résultats d'opération */}
      {operationResult && (
        <Modal
          open={!!operationResult}
          onClose={handleResultDialogClose}
          title={operationResult.success ? "Opération réussie" : "Échec de l'opération"}
          description={modalAction !== 'closeRoom' && operationResult.message}
          footer={
            <Dialog.Close asChild>
              <Button>OK</Button>
            </Dialog.Close>
          }
        >
          {modalAction === 'closeRoom' && (
            <div>
              <div className={cn(resultClass, operationResult.roomClosed ? resultSuccessClass : resultErrorClass)}>
                {operationResult.roomClosed ? '✅ Salle fermée' : '❌ Échec de fermeture'}
              </div>
              <div className={cn(resultClass, operationResult.dataSaved ? resultSuccessClass : resultErrorClass)}>
                {operationResult.dataSaved ? '✅ Données sauvegardées' : '❌ Échec de sauvegarde'}
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

export default AdminPanel;
