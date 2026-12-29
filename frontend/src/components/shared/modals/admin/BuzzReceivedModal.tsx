// src/components/shared/modals/BuzzReceivedModal.js
import React from 'react';
import BaseModal from '../BaseModal';

// Ajouter foundArtist et foundTitle aux props
const BuzzReceivedModal = ({ show, pseudo, roomType, onJudgeResponse, onPass, foundArtist, foundTitle }) => {
  return (
    <BaseModal show={show} title="Buzz reçu">
      <p><b>{pseudo}</b> a buzzé !</p>
      <p><i>Type de jeu : {roomType}</i></p>

      <div className="modal-footer judge-actions d-flex flex-wrap justify-content-center"> {/* Utiliser flex-wrap pour les petits écrans */}
        {roomType === 'Standard' ? (
          <>
            <button
              className="btn btn-success m-1" // Ajouter marge
              onClick={() => onJudgeResponse('correct')} // Utiliser 'correct'
            >
              Bonne réponse
            </button>
            <button
              className="btn btn-danger m-1" // Ajouter marge
              onClick={() => onJudgeResponse('incorrect')} // Utiliser 'incorrect'
            >
              Mauvaise réponse
            </button>
          </>
        ) : ( // Cas 'Titre/Artiste'
          <>
            {/* Les boutons sont grisés plutôt que masqués pour garder leur place */}
            <button
              className="btn btn-info m-1" // Couleur différente pour titre/artiste
              onClick={() => onJudgeResponse('correct_title')}
              disabled={foundTitle}
            >
              Bon titre
            </button>
            <button
              className="btn btn-info m-1"
              onClick={() => onJudgeResponse('correct_artist')}
              disabled={foundArtist}
            >
              Bon artiste
            </button>
            <button
              className="btn btn-success m-1"
              onClick={() => onJudgeResponse('correct_both')} // Jugement pour les deux corrects
              disabled={foundArtist || foundTitle}
            >
              Tout est bon
            </button>
            <button
              className="btn btn-danger m-1"
              onClick={() => onJudgeResponse('incorrect')}
            >
              Mauvaise réponse
            </button>
          </>
        )}
        {/* Bouton Passer commun */}
        <button
          className="btn btn-secondary m-1"
          onClick={onPass}
        >
          Passer / Annuler
        </button>
      </div>
    </BaseModal>
  );
};

export default BuzzReceivedModal;