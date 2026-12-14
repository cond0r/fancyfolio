import { connect } from '../../packages/db/src/client.ts';
import { migrateDatabase } from '../../packages/db/test/setup.ts';
import { databaseUrls } from './database.ts';

const name = process.argv[2] ?? '';
const urls = databaseUrls(name);

const maintenance = connect(urls.maintenance);
try {
  await maintenance.query(`drop database if exists ${name} with (force)`);
  await maintenance.query(`create database ${name}`);
} finally {
  await maintenance.end();
}
await migrateDatabase(urls.owner);

process.env.DATABASE_URL = urls.app;
process.env.AUTH_DATABASE_URL = urls.auth;
const { seedSite } = await import('../../apps/api/scripts/fixture/seed.ts');
const { ines } = await import('../../apps/api/scripts/fixture/sites/ines.ts');
await seedSite(ines);
console.log(`Seeded ${name}.`);
process.exit(0);
