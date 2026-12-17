import { connect } from '../../packages/db/src/client.ts';
import { tenantLimits } from '../../packages/db/src/with-tenant.ts';
import { migrateDatabase } from '../../packages/db/test/setup.ts';
import { databaseUrls } from './database.ts';

const name = process.argv[2] ?? '';
const urls = databaseUrls(name);

async function step<T>(title: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw new Error(`${title} failed`, { cause: error });
  }
}

const maintenance = connect(urls.maintenance, tenantLimits);
try {
  await step(`drop database ${name}`, () =>
    maintenance.query(`drop database if exists ${name} with (force)`),
  );
  await step(`create database ${name}`, () => maintenance.query(`create database ${name}`));
} finally {
  await maintenance.end();
}
await step(`migrate ${name}`, () => migrateDatabase(urls.owner, tenantLimits));

process.env.DATABASE_URL = urls.app;
process.env.AUTH_DATABASE_URL = urls.auth;
const { seedSite } = await import('../../apps/api/scripts/fixture/seed.ts');
const { ines } = await import('../../apps/api/scripts/fixture/sites/ines.ts');
const { noor } = await import('../../apps/api/scripts/fixture/sites/noor.ts');
const { mallory } = await import('../../apps/api/scripts/fixture/sites/mallory.ts');
for (const site of [ines, noor, mallory]) {
  await step(`seed ${site.subdomain} into ${name}`, () => seedSite(site));
}
console.log(`Seeded ${name}.`);
process.exit(0);
