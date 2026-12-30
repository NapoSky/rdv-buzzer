import React from 'react';
import Button from '../../../ui/Button';
import Modal from '../../../ui/Modal';

const PostCloseModal = ({ 
  show, 
  closeStatus, 
  onClose 
}) => {
  // Fonction pour déterminer le message de sauvegarde
  const getSaveMessage = () => {
    if (closeStatus.saveRequested === false) {
      // L'utilisateur n'a pas voulu sauvegarder
      return '📝 Salle non sauvegardée';
    } else if (closeStatus.dataSaved === true) {
      // L'utilisateur voulait sauvegarder et ça a marché
      return '✔️ Données sauvegardées';
    } else {
      // L'utilisateur voulait sauvegarder mais ça a échoué
      return '❌ Échec de la sauvegarde';
    }
  };
  
  return (
    <Modal
      open={show}
      title="Salle fermée"
      dismissible={false}
      footer={<Button variant="success" onClick={onClose}>Fermer</Button>}
    >
      <p className="tw:m-0 tw:mb-2">Status de fermeture : {closeStatus.roomClosed ? '✔️ Salle fermée' : '❌ Salle non fermée'}</p>
      <p className="tw:m-0">Status de sauvegarde : {getSaveMessage()}</p>
    </Modal>
  );
};

export default PostCloseModal;
