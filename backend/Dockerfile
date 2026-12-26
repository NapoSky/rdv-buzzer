FROM node:22-alpine AS build
WORKDIR /usr/src/app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build && npm prune --omit=dev

FROM gcr.io/distroless/nodejs22-debian12
WORKDIR /usr/src/app
# Copier d'abord les node_modules
COPY --from=build /usr/src/app/node_modules ./node_modules
# Copier uniquement les fichiers nécessaires de l'étape de build
COPY --from=build /usr/src/app/dist ./dist

CMD ["./dist/server.js"]