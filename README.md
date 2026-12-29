# 🎙️ RDV-Buzzer : Vue d'ensemble

[![License: CC BY-NC 4.0](https://img.shields.io/badge/License-CC%20BY--NC%204.0-lightgrey.svg)](https://creativecommons.org/licenses/by-nc/4.0/)

Ce dépôt contient deux applications principales qui forment un système complet de quiz avec buzzer en temps réel :

> ⚠️ **Licence** : Ce projet est sous licence [CC BY-NC 4.0](LICENSE). L'utilisation commerciale est interdite sauf pour l'auteur original.

---

## Développement local

Depuis la racine du dépôt, utilisez Node.js 26 et installez Corepack, désormais distribué séparément. Corepack sélectionne la version de pnpm définie dans `package.json`.

```bash
npm install --global corepack@0.37.0
corepack enable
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

## Architecture Globale
1. **Frontend** gère l’interface utilisateur et communique avec le **Backend** via HTTP et WebSockets.  
2. **Backend** assure la logique métier (buzzer, sessions de quiz, scores) et expose des routes API ainsi qu’un serveur WebSocket.

Assurez-vous de configurer correctement les variables d’environnement pour que les deux parties puissent communiquer et partager la même clé de sécurité (`APP_SECRET` / `VITE_APP_SECRET`).
