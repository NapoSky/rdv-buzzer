FROM node:26-trixie-slim AS workspace
WORKDIR /usr/src/app
RUN npm install --global corepack@0.37.0 && corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/

FROM workspace AS build
RUN pnpm --filter buzzer-backend install --frozen-lockfile
COPY backend ./backend
RUN pnpm --filter buzzer-backend build

FROM workspace AS production-deps
RUN pnpm --filter buzzer-backend install --prod --frozen-lockfile

FROM gcr.io/distroless/nodejs26-debian13
WORKDIR /usr/src/app/backend
COPY --from=production-deps /usr/src/app/node_modules /usr/src/app/node_modules
COPY --from=production-deps /usr/src/app/backend/node_modules ./node_modules
COPY --from=build /usr/src/app/backend/dist ./dist

CMD ["./dist/server.js"]
