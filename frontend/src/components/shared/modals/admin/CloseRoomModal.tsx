import React from 'react';
import Button from '../../../ui/Button';
import Modal from '../../../ui/Modal';

const CloseRoomModal = ({ show, onConfirm, onCancel }) => {
  return (
    <Modal
      open={show}
      title="Confirmer la fermeture"
      dismissible={false}
      footer={(
        <>
          <Button variant="secondary" onClick={onCancel}>
            Annuler
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            Fermer la salle
          </Button>
        </>
      )}
    >
      <p className="tw:m-0">Êtes-vous sûr de vouloir fermer la salle ?</p>
    </Modal>
  );
};

export default CloseRoomModal;
