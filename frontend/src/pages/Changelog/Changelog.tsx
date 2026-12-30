import { 
  CalendarIcon, 
  StarIcon, 
  ExclamationTriangleIcon, 
  MagicWandIcon,
  Component1Icon
} from '@radix-ui/react-icons';
import './Changelog.css';

function Changelog() {
  // Données du changelog - vous pouvez les externaliser dans un fichier JSON plus tard
  const changelogEntries = [
    {
      version: "2.9.0",
      date: "2026-12-30",
      type: "minor",
      title: "Tout tient à l’écran",
      changes: [
        {
          type: "feature",
          text: "Client : Sur Android, la salle s’affiche en plein écran."
        },
        {
          type: "improvement",
          text: "Client : La salle se joue en portrait, le paysage est bloqué."
        },
        {
          type: "fix",
          text: "Admin : La liste des joueurs reste lisible sur les écrans bas, les tablettes et en écran partagé."
        },
        {
          type: "fix",
          text: "Admin : Le menu ne déborde plus, il passe derrière le bouton ☰ sur les fenêtres étroites."
        },
        {
          type: "fix",
          text: "Client : Plus rien n’est coupé par les barres du navigateur."
        },
        {
          type: "fix",
          text: "Spectateur : La page tient dans la hauteur visible des téléphones et tablettes."
        }
      ]
    },
    {
      version: "2.8.0",
      date: "2026-12-29",
      type: "minor",
      title: "Tous en chœur",
      changes: [
        {
          type: "feature",
          text: "Spectateur : Une fois le morceau trouvé, ses paroles défilent façon karaoké. Elles peuvent être coupées depuis le menu musique."
        },
        {
          type: "fix",
          text: "Admin : Les droits opérateur s’appliquent dès la connexion, sans recharger la page, et ses salles ne sont plus sauvegardées."
        }
      ]
    },
    {
      version: "2.7.0",
      date: "2026-12-29",
      type: "minor",
      title: "Des buzz qui en jettent",
      changes: [
        {
          type: "feature",
          text: "Spectateur : Buzz, verdicts et décompte s’affichent en plein écran animé."
        },
        {
          type: "feature",
          text: "Spectateur : Pendant la musique, un vinyle tourne et des cartes dévoilent l’artiste et le titre."
        },
        {
          type: "improvement",
          text: "Admin : La connexion de l’accueil est repliée derrière « La cave du patron »."
        },
        {
          type: "improvement",
          text: "Client : Buzzer plus grand avec une couleur par état, et classement déplié bien plus fourni."
        },
        {
          type: "improvement",
          text: "Spectateur : Thèmes épurés et QR codes plus grands."
        },
        {
          type: "fix",
          text: "Client : Plus rien ne se chevauche sur les petits écrans."
        }
      ]
    },
    {
      version: "2.6.1",
      date: "2026-12-29",
      type: "patch",
      title: "Pénalités fiabilisées et confort de jeu",
      changes: [
        {
          type: "feature",
          text: "Client : Le temps de pénalité s’affiche sur le buzzer avec un anneau orangé. Il se fige tant qu’un autre joueur attend son jugement et la pénalité est annulée à la piste ou question suivante."
        },
        {
          type: "feature",
          text: "Spectateur : Le QR Code WiFi peut être masqué depuis la fenêtre des QR codes."
        },
        {
          type: "improvement",
          text: "Admin : L’expulsion d’un joueur demande une confirmation et la fermeture de salle propose « Annuler » ou « Fermer la salle »."
        },
        {
          type: "improvement",
          text: "Admin : Les boutons de jugement gardent leur place, les réponses déjà trouvées apparaissent en pointillés."
        },
        {
          type: "improvement",
          text: "Admin : « Reset Buzzer » lève les pénalités en cours, « Passer / Annuler » les conserve."
        },
        {
          type: "improvement",
          text: "Client : Les notifications s’empilent au-dessus du classement, disparaissent plus vite et ne bloquent plus le buzzer."
        },
        {
          type: "fix",
          text: "Admin : Ouvrir l’adresse d’une salle admin sans être connecté ne retire plus la main à l’administrateur."
        },
        {
          type: "fix",
          text: "Client : La pénalité ne se contourne plus en rechargeant la page, avec une pause ou grâce à la mauvaise réponse d’un autre joueur."
        }
      ]
    },
    {
      version: "2.6.0",
      date: "2026-12-29",
      type: "minor",
      title: "Nouvelle intégration : YouTube",
      changes: [
        {
          type: "feature",
          text: "Admin : YouTube rejoint Spotify. Il suffit de coller l’adresse d’une playlist pour lancer un blindtest, sans compte obligatoire (playlist publique ou non répertoriée, 200 titres maximum)."
        },
        {
          type: "feature",
          text: "Admin : Une partie YouTube se joue comme avec Spotify : pause automatique au buzz, reprise après le jugement, numéro de piste et révélation du titre et de l’artiste chez les joueurs."
        },
        {
          type: "feature",
          text: "Admin : Les boutons piste précédente, lecture/pause et piste suivante accompagnent YouTube comme Spotify."
        },
        {
          type: "improvement",
          text: "Admin : Un bouton musique unique permet de choisir entre Spotify et YouTube."
        },
        {
          type: "improvement",
          text: "Admin : Les fenêtres musicales tiennent sur l’écran d’une tablette sans défilement et se ferment d’elles-mêmes au buzz."
        },
        {
          type: "fix",
          text: "Admin : Recharger la page pendant une pénalité ne rouvre plus la fenêtre de buzz d’un joueur déjà jugé."
        }
      ]
    },
    {
      version: "2.5.0",
      date: "2026-12-29",
      type: "minor",
      title: "Reconnexion plus fiable et scores conservés",
      changes: [
        {
          type: "fix",
          text: "Général : Après une coupure, les joueurs, les admins et les spectateurs retrouvent automatiquement leur salle, avec les scores et l’état de pause."
        },
        {
          type: "fix",
          text: "Classement : Les scores de chaque salle sont enregistrés quand plusieurs salles ferment en même temps."
        },
        {
          type: "improvement",
          text: "Général : L’application repose désormais sur une base logicielle modernisée pour faciliter les mises à jour et l’ajout de nouvelles fonctionnalités (TypeScript 7)."
        },
        {
          type: "improvement",
          text: "Admin : La gestion de la musique a été revue pour préparer l’arrivée d’autres services aux côtés de Spotify."
        }
      ]
    },
    {
      version: "2.4.0",
      date: "2026-01-24",
      type: "minor",
      title: "Branding multi-instance et améliorations admin",
      changes: [
        {
          type: "feature",
          text: "Admin : Bouton 'Vue Spectateur' pour ouvrir la vue spectateur dans un nouvel onglet directement depuis l'interface admin"
        },
        {
          type: "feature",
          text: "Branding : Système de branding multi-instance permettant de personnaliser l'application pour différents établissements"
        },
        {
          type: "feature",
          text: "Spectateur : QR Code WiFi généré dynamiquement à partir de la configuration du brand"
        },
        {
          type: "feature",
          text: "Spectateur : Icône QR code ajoutée au badge pour indiquer l'accès aux QR codes"
        },
        {
          type: "improvement",
          text: "Options : Le type de salle 'Titre/Artiste' est maintenant sélectionné par défaut à la création"
        },
        {
          type: "improvement",
          text: "Branding : Logo, textes promotionnels, liens Instagram et nom d'établissement configurables dynamiquement"
        },
        {
          type: "improvement",
          text: "Header : Nom de l'établissement affiché dynamiquement selon le brand configuré"
        }
      ]
    },
    {
      version: "2.3.2",
      date: "2025-11-16",
      type: "minor",
      title: "Corrections critiques et optimisations gameplay",
      changes: [
        {
          type: "feature",
          text: "Admin : Ajout d'un mot de passe opérateur avec droits limités (création de salles sans sauvegarde, pas d'accès au classement ni fermeture de salles)"
        },
        {
          type: "feature",
          text: "Client : Ajout d'un court délai après réponse partielle pour éviter les réponses précipitées d'un même joueur"
        },
        {
          type: "feature",
          text: "Client : Décompte visuel circulaire lors du délai de changement de piste Spotify avec animation progressive"
        },
        {
          type: "feature",
          text: "Client : Le buzzer se grise automatiquement lorsque la musique/question est entièrement trouvée"
        },
        {
          type: "feature",
          text: "HomePage : Détection automatique du code de salle depuis l'URL (QR code) avec scroll et focus sur le champ pseudo"
        },
        {
          type: "feature",
          text: "Spectateur : QR Code dynamique généré avec le code de salle et logo RDV pour faciliter la connexion des joueurs"
        },
        {
          type: "fix",
          text: "Admin : Correction d'un bug critique où certains buzzs n'étaient pas reçus après un jugement"
        },
        {
          type: "fix",
          text: "Backend : Correction d'erreurs internes lors du traitement des buzzs"
        },
        {
          type: "fix",
          text: "Client : Correction des erreurs de synchronisation lors des reconnexions"
        },
        {
          type: "improvement",
          text: "Admin : Réduction du timer Spotify de 5s à 3s pour un gameplay plus fluide"
        },
        {
          type: "improvement",
          text: "Admin : Restauration correcte du timer Spotify lors des reconnexions clients"
        },
        {
          type: "improvement",
          text: "Backend : Réduction significative du spam de logs pour améliorer les performances"
        },
        {
          type: "improvement",
          text: "Paramètres : Ajustement des valeurs par défaut (pénalité de 5 à 9 points, délai de 3 à 5s)"
        },
        {
          type: "improvement",
          text: "Spectateur : Amélioration drastique de l'affichage de tous les éléments pour une meilleure lisibilité"
        }
      ]
    },
    {
      version: "2.3.1",
      date: "2025-11-12",
      type: "patch",
      title: "Amélioration stabilité et expérience mobile",
      changes: [
        {
          type: "feature",
          text: "Admin : Persistance des salles en base de données en cas de crash serveur"
        },
        {
          type: "improvement",
          text: "Client : Buzzer plus sensitif sur mobile, correction rendu visuel"
        },
        {
          type: "improvement",
          text: "Admin : Amélioration de l'affichage sur Tablette Galaxy Tab S7 FE"
        },
        {
          type: "improvement",
          text: "Admin : Amélioration tableau d'analyse sur l'état des buzzs"
        },
        {
          type: "fix",
          text: "Admin : L'admin récupère correctement le dernier buzz en cas de reconnexion dans une salle en cours"
        },
        {
          type: "fix",
          text: "Classement : Correction d'un bug d'affichage du nombre d'entrées dans le classement"
        }
      ]
    },
    {
      version: "2.3.0",
      date: "2025-11-10",
      type: "minor",
      title: "Buzzers plus précis et mode spectateur amélioré",
      changes: [
        {
          type: "feature",
          text: "Affichage d'un compte à rebours de 5 secondes avant chaque changement de musique"
        },
        {
          type: "feature",
          text: "Admin : Nouvelle page d'analytiques détaillées pour suivre l'activité des salles"
        },
        {
          type: "improvement",
          text: "Client : Amélioration majeure de la précision des buzzers grâce à la synchronisation temporelle serveur"
        },
        {
          type: "improvement",
          text: "Client : Optimisation de la compatibilité avec React 19.2 pour de meilleures performances"
        },
        {
          type: "improvement",
          text: "Spectateur : Ajout du QR Code WiFi dans la modale (à côté du QR Code de la salle)"
        },
        {
          type: "improvement",
          text: "Spectateur : Agrandissement de la modale des QR Codes (+20%) pour une meilleure visibilité"
        },
        {
          type: "improvement",
          text: "Spectateur : Le code de la salle est maintenant beaucoup plus visible et lisible"
        },
        {
          type: "improvement",
          text: "Spectateur : Ajout du nom de la playlist Spotify en cours dans l'affichage"
        },
        {
          type: "fix",
          text: "Spectateur : Les titres et artistes trop longs ne déforment plus l'affichage Spotify"
        },
      ]
    },
    {
      version: "2.2.5",
      date: "2025-08-07",
      type: "patch",
      title: "Correction problème pseudo",
      changes: [
        {
          type: "fix",
          text: "Correction qui empêchait les joueurs d'utiliser un pseudo contenant le caractère '&'"
        }
      ]
    },
    {
      version: "2.2.4",
      date: "2025-08-05",
      type: "patch",
      title: "Correction gestion Spotify",
      changes: [
        {
          type: "fix",
          text: "Admin : Correction du rafraichissement du jeton Spotify pour éviter les erreurs de connexion passé 1h de jeu"
        }
      ]
    },
    {
      version: "2.2.3",
      date: "2025-07-12",
      type: "patch",
      title: "Corrections gestion pause côté Admin",
      changes: [
        {
          type: "fix",
          text: "Admin : Correction de la possibilité de mettre en pause ou de reprendre la partie depuis le panel d'administration"
        }
      ]
    },
    {
      version: "2.2.2",
      date: "2025-07-05",
      type: "patch",
      title: "Corrections gestion buzz côté Admin",
      changes: [
        {
          type: "fix",
          text: "Admin : Correction de l'affichage des buzzers dans le panel d'administration"
        }
      ]
    },
    {
      version: "2.2.1",
      date: "2025-06-29",
      type: "patch",
      title: "Corrections désynchronisation et antispam client",
      changes: [
        {
          type: "improvement",
          text: "Amélioration de l'antispam client pour éviter les buzzs multiples en cas de latence réseau"
        },
        {
          type: "improvement",
          text: "Spectateur : Agrandissement des textes de l'affichage Spotify pour une meilleure lisibilité"
        },
        {
          type: "fix",
          text: "Correction de la gestion des tokens Spotify pour éviter les erreurs de connexion"
        },
        {
          type: "fix",
          text: "Admin : Correction des problèmes de désynchronisation lors d'un spam de buzzs client"
        },
        {
          type: "fix",
          text: "Spectateur : Correction de l'affichage Spotify et des scores dans le mode spectateur"
        }
      ]
    },
    {
      version: "2.2.0",
      date: "2025-06-24",
      type: "minor",
      title: "Ajout du mode spectateur",
      changes: [
        {
          type: "feature",
          text: "Ajout du mode spectateur pour suivre les parties en temps réel (à condition d'avoir le code 😏)"
        },
        {
          type: "improvement",
          text: "Spectateur : Le bouton 'spectateur' permet d'afficher le QR code du RDV-Buzzer"
        },
        {
          type: "improvement",
          text: "Spectateur : L'oeil permet de cacher le code de la salle"
        },
        {
          type: "improvement",
          text: "Le mode spectateur s'affiche à condition d'entrer un code de salle valide"
        },
        {
          type: "fix",
          text: "L'interface indique si le code de la salle est invalide"
        }
      ]
    },
    {
      version: "2.1.0",
      date: "2025-06-22",
      type: "minor",
      title: "Ajout spotify, amélioration des buzzers et correctifs mineurs",
      changes: [
        {
          type: "feature",
          text: "Ajout du nombre de musiques restantes dans la salle (Spotify)"
        },
        {
          type: "feature",
          text: "Ajout de la page Nouveautés dans le menu"
        },
        {
          type: "improvement",
          text: "Amélioration majeure de la gestion des buzzers (compensation des latences réseau)"
        },
        {
          type: "fix",
          text: "Correction de la mise en veille automatique de l'écran (Android et iOS)"
        },
        {
          type: "fix",
          text: "Amélioration de la gestion des déconnexions clients avec reconnexion automatique (problème réseau)"
        },
        {
          type: "fix",
          text: "Admin: Découplage de l'intégration Spotify pour permettre à une salle sans intégration de fonctionner correctement"
        },
        {
          type: "fix",
          text: "Empêcher le navigateur de traduire les textes de l'interface utilisateur"
        }
      ]
    },
    {
      version: "2.0.1",
      date: "2025-04-16",
      type: "minor",
      title: "Nouvelles options de salle et corrections de bugs",
      changes: [
        {
          type: "feature",
          text: "Permettre de générer des salles Standard ou Titre/Artiste"
        },
        {
          type: "feature",
          text: "Afficher le titre et l'artiste de la musique en cours (Spotify)"
        },
        {
          type: "fix",
          text: "Corrections de bugs mineurs dans l'interface utilisateur"
        }
      ]
    },
    {
      version: "2.0.0",
      date: "2025-03-19",
      type: "major",
      title: "Version majeure - Nouvelle interface et fonctionnalités",
      changes: [
        {
          type: "feature",
          text: "Intégration complète Spotify avec pause automatique"
        },
        {
          type: "feature",
          text: "Eviter la mise en veille automatique de l'écran pendant les parties"
        },
        {
          type: "improvement",
          text: "Meilleur affichage des scores et des modales de buzz"
        }
      ]
    },
    {
      version: "1.0.0",
      date: "2025-02-26",
      type: "major",
      title: "Version majeure - Naissance du RDV-Buzzer 🍾",
      changes: [
        {
          type: "feature",
          text: "Création et gestion de salles avec codes"
        },
        {
          type: "feature",
          text: "Système de buzzers pour les joueurs en temps réel"
        },
        {
          type: "feature",
          text: "Suivi des scores et classement des joueurs"
        },
        {
          type: "feature",
          text: "Intégration Spotify pour mettre en pause automatiquement la musique lors d'un buzzer"
        },
        {
          type: "feature",
          text: "Thème sombre et clair pour l'interface"
        },
        {
          type: "feature",
          text: "Panel d'administration pour gérer les salles et les joueurs"
        },
      ]
    }
  ];

  const getVersionTypeClass = (type) => {
    switch (type) {
      case 'major': return 'version-major';
      case 'minor': return 'version-minor';
      case 'patch': return 'version-patch';
      default: return 'version-patch';
    }
  };

  const getChangeIcon = (type) => {
    switch (type) {
      case 'feature': return <StarIcon className="change-icon feature" />;
      case 'fix': return <ExclamationTriangleIcon className="change-icon fix" />;
      case 'improvement': return <MagicWandIcon className="change-icon improvement" />;
      default: return <MagicWandIcon className="change-icon" />;
    }
  };

  const getChangeTypeClass = (type) => {
    switch (type) {
      case 'feature': return 'change-feature';
      case 'fix': return 'change-fix';
      case 'improvement': return 'change-improvement';
      default: return 'change-improvement';
    }
  };

  return (
    <div className="changelog-container">
      <div className="changelog-header">
        <h1 className="changelog-title">
          <Component1Icon className="title-icon" />
          Nouveautés
        </h1>
        <p className="changelog-subtitle">
          Découvrez les dernières améliorations et fonctionnalités ajoutées au RDV-Buzzer
        </p>
      </div>

      <div className="changelog-content">
        {changelogEntries.map((entry, index) => (
          <div key={index} className="changelog-entry">
            <div className="entry-header">
              <div className="version-info">
                <span className={`version-badge ${getVersionTypeClass(entry.type)}`}>
                  v{entry.version}
                </span>
                <div className="entry-meta">
                  <CalendarIcon className="date-icon" />
                  <span className="entry-date">
                    {new Date(entry.date).toLocaleDateString('fr-FR', {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric'
                    })}
                  </span>
                </div>
              </div>
              <h2 className="entry-title">{entry.title}</h2>
            </div>

            <div className="changes-list">
              {entry.changes.map((change, changeIndex) => (
                <div key={changeIndex} className={`change-item ${getChangeTypeClass(change.type)}`}>
                  {getChangeIcon(change.type)}
                  <span className="change-text">{change.text}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="changelog-footer">
        <div className="legend">
          <h3>Légende</h3>
          <div className="legend-items">
            <div className="legend-item">
              <StarIcon className="change-icon feature" />
              <span>Nouvelle fonctionnalité</span>
            </div>
            <div className="legend-item">
              <MagicWandIcon className="change-icon improvement" />
              <span>Amélioration</span>
            </div>
            <div className="legend-item">
              <ExclamationTriangleIcon className="change-icon fix" />
              <span>Correction de bug</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Changelog;
