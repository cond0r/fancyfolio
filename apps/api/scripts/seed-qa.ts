import { parseEnv } from '@fancyfolio/contracts';
import { loopbackHosts } from '@fancyfolio/db';
import { databaseEnv, env, seedQaEnv } from '../src/env.ts';
import { ines } from './fixture/sites/ines.ts';
import { noor } from './fixture/sites/noor.ts';

const qaSites = [ines, noor];

export async function seedQa(source: Record<string, string | undefined>): Promise<void> {
  const { QA_PASSWORD: password } = parseEnv(seedQaEnv, source);
  const { DATABASE_URL } = parseEnv(databaseEnv, process.env);
  for (const url of [DATABASE_URL, env.AUTH_DATABASE_URL]) {
    if (!loopbackHosts.has(new URL(url).hostname)) {
      throw new Error('Refused: the QA seed writes only to a local database');
    }
  }
  // imported after the host check: auth.ts builds its pool at import
  const { seedSite } = await import('./fixture/seed.ts');
  for (const site of qaSites) await seedSite({ ...site, password });
}

if (import.meta.main) {
  await seedQa(process.env);
  console.log(`QA users ready: ${qaSites.map((s) => `${s.email} (${s.subdomain})`).join(', ')}`);
  process.exit(0);
}
