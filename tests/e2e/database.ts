import { loopbackHosts } from '../../packages/db/src/client.ts';
import { roleUrl } from '../../packages/db/test/setup.ts';

export const e2eDatabase = 'fancyfolio_e2e';

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (value === undefined || value === '') throw new Error(`e2e needs ${name}`);
  return value;
}

function urlFor(base: string, database: string): string {
  const url = new URL(base);
  url.pathname = `/${database}`;
  return url.href;
}

export function databaseUrls(database: string, env: NodeJS.ProcessEnv = process.env) {
  const owner = required(env, 'TEST_DATABASE_URL');
  if (!/^fancyfolio_e2e[a-z0-9_]*$/.test(database)) {
    throw new Error('the e2e database name must start with fancyfolio_e2e');
  }
  if (!loopbackHosts.has(new URL(owner).hostname)) {
    throw new Error('TEST_DATABASE_URL must point at a loopback host');
  }
  return {
    maintenance: urlFor(owner, 'postgres'),
    owner: urlFor(owner, database),
    app: roleUrl(urlFor(owner, database), 'ff_app', required(env, 'FF_APP_PASSWORD')),
    auth: roleUrl(urlFor(owner, database), 'ff_auth', required(env, 'FF_AUTH_PASSWORD')),
  };
}
