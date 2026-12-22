import { defineConfig, devices } from '@playwright/test';
import { databaseUrls, e2eDatabase } from './tests/e2e/database.ts';

const liveblocks = 'http://127.0.0.1:1153';
const database = databaseUrls(e2eDatabase);

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: 'http://localhost:3200' },
  projects: [
    { name: 'noor-session', testMatch: 'noor-session.setup.ts' },
    {
      name: 'chromium',
      dependencies: ['noor-session'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      testMatch: 'editor/**',
      grep: /@engine/,
      grepInvert: /@ime/,
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      testMatch: 'editor/**',
      grep: /@engine/,
      grepInvert: /@ime/,
      use: { ...devices['Desktop Safari'] },
    },
  ],
  webServer: [
    {
      command:
        'apps/api/node_modules/.bin/liveblocks dev --host 127.0.0.1 --port 1153 --no-persist --no-check',
      port: 1153,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
      reuseExistingServer: false,
    },
    {
      command: `node tests/e2e/setup-db.ts ${e2eDatabase} && pnpm --filter ./apps/web build && npx -y vercel@64.5.0 dev --local --yes --listen 127.0.0.1:3200`,
      env: {
        DATABASE_URL: database.app,
        AUTH_DATABASE_URL: database.auth,
        BETTER_AUTH_SECRET: 'unused-auth-secret-Z7-0123456789abcdef',
        BETTER_AUTH_URL: 'http://localhost:3200',
        CLIENT_IP_HEADER: 'x-forwarded-for',
        SIGNUP_ALLOWLIST: ['ada', 'lena', 'kai']
          .map((name) => `${name}@invited.example.test`)
          .join(','),
        WEB_URL: 'http://localhost:3200',
        REVALIDATE_SECRET: 'e2e-revalidate-secret-Z7-0123456789abcdef',
        ROOT_DOMAIN: 'localhost',
        VERCEL_TELEMETRY_DISABLED: '1',
        LIVEBLOCKS_SECRET_KEY: 'sk_localdev',
        LIVEBLOCKS_BASE_URL: liveblocks,
        NEXT_PUBLIC_LIVEBLOCKS_BASE_URL: liveblocks,
      },
      url: 'http://localhost:3200/api/health',
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
      timeout: 300_000,
      reuseExistingServer: false,
    },
  ],
});
