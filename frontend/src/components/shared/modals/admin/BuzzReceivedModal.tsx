// src/components/shared/modals/BuzzReceivedModal.js
import React from 'react';
import Button from '../../../ui/Button';
import Modal from '../../../ui/Modal';
import { cn } from '../../../ui/cn';

const judge = 'tw:max-md:w-full tw:short:py-2.5';
// Réponse déjà trouvée : le bouton garde sa place mais ne ressemble plus à un choix.
// Le contour est un outline pour ne pas changer sa taille.
const found = 'tw:disabled:bg-transparent tw:disabled:text-gray-500/85 tw:disabled:opacity-100! tw:disabled:outline-2 tw:disabled:outline-dashed tw:disabled:outline-gray-500/55 tw:disabled:-outline-offset-2';

// Le focus reste sur le message : une touche Entrée ne doit juger personne
const focusOnMount = (element: HTMLDivElement | null) => element?.focus();

// Ajouter foundArtist et foundTitle aux props
const BuzzReceivedModal = ({ show, pseudo, roomType, onJudgeResponse, onPass, foundArtist, foundTitle, answer }: {
  show: boolean;
  pseudo: string;
  roomType?: string;
  onJudgeResponse: (judgment: string) => void;
  onPass: () => void;
  foundArtist: boolean;
  foundTitle: boolean;
  /** Ligne à deviner, en mode « Finis les paroles ». */
  answer?: string;
}) => {
  return (
    <Modal open={show} title="Buzz reçu" dismissible={false}>
      <div ref={focusOnMount} tabIndex={-1} className="tw:outline-none">
        <p className="tw:m-0 tw:mb-2"><b>{pseudo}</b> a buzzé !</p>
        <p className="tw:mt-0 tw:mb-4">{answer ? <>Paroles attendues : <b>« {answer} »</b></> : <i>Type de jeu : {roomType}</i>}</p>
      </div>

      <div className="tw:flex tw:flex-wrap tw:justify-center tw:gap-2 tw:border-0 tw:border-t tw:border-solid tw:border-line tw:pt-4 tw:dark:border-line-dark">
        {roomType === 'Standard' ? (
          <>
            <Button
              variant="success"
              size="lg"
              className={judge}
              onClick={() => onJudgeResponse('correct')} // Utiliser 'correct'
            >
              Bonne réponse
            </Button>
            <Button
              variant="danger"
              size="lg"
              className={judge}
              onClick={() => onJudgeResponse('incorrect')} // Utiliser 'incorrect'
            >
              Mauvaise réponse
            </Button>
          </>
        ) : ( // Cas 'Titre/Artiste'
          <>
            {/* Les boutons sont grisés plutôt que masqués pour garder leur place */}
            <Button
              variant="info" // Couleur différente pour titre/artiste
              size="lg"
              className={cn(judge, found)}
              onClick={() => onJudgeResponse('correct_title')}
              disabled={foundTitle}
            >
              Bon titre
            </Button>
            <Button
              variant="info"
              size="lg"
              className={cn(judge, found)}
              onClick={() => onJudgeResponse('correct_artist')}
              disabled={foundArtist}
            >
              Bon artiste
            </Button>
            <Button
              variant="success"
              size="lg"
              className={cn(judge, found)}
              onClick={() => onJudgeResponse('correct_both')} // Jugement pour les deux corrects
              disabled={foundArtist || foundTitle}
            >
              Tout est bon
            </Button>
            <Button
              variant="danger"
              size="lg"
              className={judge}
              onClick={() => onJudgeResponse('incorrect')}
            >
              Mauvaise réponse
            </Button>
          </>
        )}
        {/* Bouton Passer commun */}
        <Button
          variant="secondary"
          size="lg"
          className={judge}
          onClick={onPass}
        >
          Passer / Annuler
        </Button>
      </div>
    </Modal>
  );
};

export default BuzzReceivedModal;
