import { expect, it } from 'vitest';
import { databaseUrls } from '../e2e/database.ts';

it.each([
  { host: 'postgres', GITHUB_ACTIONS: 'true', accepted: true },
  { host: 'postgres', GITHUB_ACTIONS: undefined, accepted: false },
  { host: 'db.example.test', GITHUB_ACTIONS: 'true', accepted: false },
])('takes $host as the e2e host only on GitHub Actions ($GITHUB_ACTIONS)', (row) => {
  const env = {
    FF_APP_PASSWORD: 'unused',
    FF_AUTH_PASSWORD: 'unused',
    GITHUB_ACTIONS: row.GITHUB_ACTIONS,
    TEST_DATABASE_URL: `postgres://owner:pw@${row.host}:5432/postgres`,
  };
  const urls = () => databaseUrls('fancyfolio_e2e', env);
  if (row.accepted)
    expect(urls().owner).toBe(`postgres://owner:pw@${row.host}:5432/fancyfolio_e2e`);
  else expect(urls).toThrow('TEST_DATABASE_URL must point at a loopback host');
});
