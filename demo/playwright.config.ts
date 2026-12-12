import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import base from '../playwright.config.ts';

const root = join(import.meta.dirname, '..');
const [liveblocks, web] = [base.webServer ?? []].flat();
if (liveblocks === undefined || web === undefined) throw new Error('the e2e config lost a server');

export default defineConfig({
  ...base,
  testDir: '.',
  outputDir: join(root, 'test-results', 'demo'),
  timeout: 180_000,
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { ...liveblocks, cwd: root },
    { ...web, cwd: root, env: { ...web.env, NEXT_PUBLIC_REACT_SCAN: '1' } },
  ],
});
