import { defineConfig } from '@playwright/test';

// Tests de mise en page : ils démarrent un backend et un front dédiés, sur un Redis jetable.
//   docker run --rm -d -p 6379:6379 redis
//   pnpm exec playwright install chromium   (une seule fois)
//   pnpm test:layout
const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379/15';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  use: { baseURL: 'http://localhost:5199' },
  webServer: [
    {
      command: 'pnpm build && node dist/server.js',
      cwd: '../backend',
      port: 3199,
      env: { PORT: '3199', REDIS_URL: redisUrl, APP_SECRET: 'layout-tests' },
    },
    {
      command: 'pnpm dev --port 5199 --strictPort',
      port: 5199,
      env: {
        VITE_BACKEND_URL: 'http://localhost:3199',
        VITE_APP_SECRET: 'layout-tests',
        VITE_ADMIN_PASSWORD: 'layout-tests',
        VITE_BRAND: 'default',
      },
    },
  ],
});
