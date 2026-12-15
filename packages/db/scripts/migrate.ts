import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { migrationDrift } from './migration-drift.ts';
import { withOwner } from './owner.ts';

const migrationsFolder = join(import.meta.dirname, '..', 'drizzle');

await withOwner(async (db) => {
  await migrate(db, { migrationsFolder });
  const { rows } = await db.execute<{ created_at: string; hash: string }>(
    sql`select created_at::text as created_at, hash from drizzle.__drizzle_migrations`,
  );
  const drift = migrationDrift(
    readMigrationFiles({ migrationsFolder }).map((entry) => `${entry.folderMillis} ${entry.hash}`),
    rows.map((row) => `${row.created_at} ${row.hash}`),
  );
  if (drift.length > 0) {
    console.error(
      `The applied migrations differ from this checkout's journal (when, sha256):\n${drift.join('\n')}`,
    );
    process.exitCode = 1;
    return;
  }
  console.log('Migrations applied.');
});
