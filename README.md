# 🎙️ RDV-Buzzer : Vue d'ensemble

[![License: CC BY-NC 4.0](https://img.shields.io/badge/License-CC%20BY--NC%204.0-lightgrey.svg)](https://creativecommons.org/licenses/by-nc/4.0/)

Ce dépôt contient deux applications principales qui forment un système complet de quiz avec buzzer en temps réel :

> ⚠️ **Licence** : Ce projet est sous licence [CC BY-NC 4.0](LICENSE). L'utilisation commerciale est interdite sauf pour l'auteur original.

---

## Développement local

Depuis la racine du dépôt, installez [mise](https://mise.jdx.dev/getting-started.html). Il fournit Node.js 26 et la version de pnpm définie dans `package.json`.

```bash
mise trust
mise install
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
```

Démarrer Redis avant le backend et renseigner `REDIS_URL` si nécessaire.

## 1. RDV-Buzzer Frontend
- **Type :** Application React
- **Fonctionnalités clés :**  
  - **🚀 Création et gestion de salles** avec codes 
  - **👀 Mode Spectateur pour visionner la salle sur grand écran !**
  - **🔔 Système de buzzer en temps réel**  
  - **📊 Suivi des scores et mode admin**  
  - **🌓 Thème clair/sombre**

### Installation & Lancement
1. Installer les dépendances :  
   ```bash
   pnpm install --frozen-lockfile
   ```
2. Copier le fichier \`.env.example\` vers \`.env\` et ajuster les variables.  
3. Démarrer en mode développement :  
   ```bash
   pnpm --filter buzzer-frontend dev
   ```

---

## 2. RDV-Buzzer Backend
- **Type :** Serveur Node.js (Express + Socket.IO)
- **Fonctionnalités clés :**
  - **🏗️ Création et gestion de salles**  
  - **🔄 Gestion du buzzer en temps réel**  
  - **🌐 API REST et WebSockets**  
  - **🎵 Intégration de services externes (ex. Spotify)**

### Installation & Lancement

1. Installer les dépendances :  
   ```bash
   pnpm install --frozen-lockfile
   ```
2. Copier le fichier \`.env.example\` vers \`.env\` et ajuster les variables.  
3. Démarrer en mode développement :  
   ```bash
   pnpm --filter buzzer-backend dev
   ```

---

## Utilisation "out-of-the-box"
### Déploiement via Docker Compose
Les images de build Node.js 26 nécessitent un système 64 bits. Sur ARM, utilisez un système arm64.

Pour une nouvelle installation, créez un fichier Compose depuis la racine du dépôt.

```bash
cp docker-compose.example.yml docker-compose.yml
docker compose up -d --build
```

Si vous reprenez un fichier Compose de la version JavaScript, conservez vos variables, arguments de build, volumes et ports. Mettez à jour le contexte et le chemin du Dockerfile des deux services comme ci-dessous. Cet exemple suppose que le fichier Compose se trouve à la racine du dépôt.

```yaml
services:
  backend:
    build:
      context: .
      dockerfile: backend/Dockerfile
  frontend:
    build:
      context: .
      dockerfile: frontend/Dockerfile
```

Les deux Dockerfiles ont besoin du `pnpm-workspace.yaml` et du `pnpm-lock.yaml` communs. Docker résout leurs chemins `COPY` depuis le contexte de build. L’ancien contexte `./frontend` empêche donc la copie de `frontend/nginx/default.conf`.

## Playlist YouTube

En alternative à Spotify, l’administrateur peut jouer une playlist YouTube : bouton musique de la salle, **YouTube**, adresse de la playlist, **Charger**, puis un toucher sur la vidéo pour démarrer. Aucun compte, clé d’API ni variable d’environnement n’est requis.

- Le navigateur de l’administrateur (PC ou tablette) joue le son. Les buzz le mettent en pause, les jugements relancent la lecture.
- Piste précédente, lecture/pause et piste suivante sont directement dans la salle, à côté du bouton musique : le menu peut rester fermé. Les mêmes boutons pilotent Spotify lorsqu’il est connecté (compte Premium et appareil actif requis).
- Le serveur récupère titres et nom de playlist via `https://www.youtube.com/oembed` : le conteneur backend doit avoir un accès HTTPS sortant.
- Le titre et l’artiste sont déduits du titre de la vidéo (« Artiste - Titre »).
- Fermer le menu masque le lecteur sans couper la musique. Attention : les [règles YouTube](https://developers.google.com/youtube/terms/developer-policies) interdisent la lecture par un lecteur non affiché.
- La playlist doit être publique ou non répertoriée. Les « Mix » ne sont pas pris en charge et le lecteur intégré se limite à 200 titres.

## Paroles sur la vue spectateur

Avec Spotify ou YouTube, la vue spectateur affiche les paroles de [LRCLIB](https://lrclib.net) une fois le morceau entièrement trouvé (titre et artiste en mode Titre/Artiste, l’un des deux en mode Standard). Aucune clé n’est requise, seul un accès HTTPS sortant du backend vers `lrclib.net`.

- La ligne en cours est mise en avant quand LRCLIB connaît une version synchronisée de même durée (à 3 secondes près), et ses mots se colorent au fil du chant si la fiche est calée au mot. Quand les fiches ne s’accordent pas, le calage le plus partagé est retenu. Sinon, les paroles défilent au prorata du morceau.
- L’administrateur peut couper les paroles avec l’interrupteur **Paroles** du menu musique de la salle. Sous cet interrupteur, une mention signale un morceau sans mot à mot, sans synchronisation ou sans paroles.
- Rien ne s’affiche pour un instrumental, un titre inconnu ou si LRCLIB est injoignable.
- Avec YouTube, la synchronisation suit le lecteur de l’administrateur ; un clip avec introduction n’a généralement pas la durée de la version album.

## Architecture Globale
1. **Frontend** gère l’interface utilisateur et communique avec le **Backend** via HTTP et WebSockets.  
2. **Backend** assure la logique métier (buzzer, sessions de quiz, scores) et expose des routes API ainsi qu’un serveur WebSocket.

Assurez-vous de configurer correctement les variables d’environnement pour que les deux parties puissent communiquer. Les secrets (`APP_SECRET`, `ADMIN_PASSWORD`, `OPERATOR_PASSWORD`) vont uniquement sur le backend : toute variable `VITE_*` est lisible par les visiteurs.
