# Étape de build
FROM node:26-trixie-slim AS build
RUN npm install --global corepack@0.37.0 && corepack enable

# Déclaration des arguments de build
ARG VITE_BACKEND_URL
ARG VITE_ADMIN_PASSWORD
ARG VITE_OPERATOR_PASSWORD
ARG VITE_SPOTIFY_CLIENT_ID
ARG VITE_APP_SECRET
ARG VITE_BRAND=default

# Configuration des variables d'environnement pour le build
ENV VITE_BACKEND_URL=$VITE_BACKEND_URL
ENV VITE_ADMIN_PASSWORD=$VITE_ADMIN_PASSWORD
ENV VITE_OPERATOR_PASSWORD=$VITE_OPERATOR_PASSWORD
ENV VITE_SPOTIFY_CLIENT_ID=$VITE_SPOTIFY_CLIENT_ID
ENV VITE_APP_SECRET=$VITE_APP_SECRET
ENV VITE_BRAND=$VITE_BRAND

WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
RUN pnpm --filter buzzer-frontend install --frozen-lockfile
COPY frontend ./frontend
RUN pnpm --filter buzzer-frontend build


# Étape de production
FROM nginx:alpine-slim
# Le dossier de build avec Vite est "dist" au lieu de "build"
COPY --from=build /app/frontend/dist /usr/share/nginx/html
# Copie de la config Nginx personnalisée
COPY frontend/nginx/default.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]