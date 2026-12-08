import { type ExtractTablesWithRelations, type SQL, sql } from 'drizzle-orm';
import { drizzle, type NodePgTransaction } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { connect } from '../src/client.ts';
import { authTables } from './auth-tables.ts';
import { requireWritable, rows } from './fixtures.ts';

const { appUrl, authUrl } = inject('db');
const app = connect(appUrl);
const auth = connect(authUrl);

beforeAll(requireWritable);

afterAll(async () => {
  await Promise.all([app.end(), auth.end()]);
});

type Transaction = NodePgTransaction<
  Record<string, never>,
  ExtractTablesWithRelations<Record<string, never>>
>;

async function inRollback(pool: Pool, run: (tx: Transaction) => Promise<void>): Promise<void> {
  const rollback = new Error('rollback');
  await expect(
    drizzle(pool).transaction(async (tx) => {
      await run(tx);
      throw rollback;
    }),
  ).rejects.toBe(rollback);
}

describe.each(authTables)('ff_app on %s', (table) => {
  it('is refused SELECT, INSERT, UPDATE and DELETE', async () => {
    const denied = { cause: { code: '42501' } };
    const db = drizzle(app);
    const name = sql.identifier(table);
    await expect(db.execute(sql`select 1 from ${name}`)).rejects.toMatchObject(denied);
    await expect(db.execute(sql`insert into ${name} default values`)).rejects.toMatchObject(denied);
    await expect(db.execute(sql`update ${name} set id = id`)).rejects.toMatchObject(denied);
    await expect(db.execute(sql`delete from ${name}`)).rejects.toMatchObject(denied);
  });
});

describe('ff_auth', () => {
  it('selects, inserts, updates and deletes its own rows in every auth table', async () => {
    const neighbour = drizzle(auth);
    await neighbour.execute(
      sql`insert into rate_limits (key, count, last_request) values ('rate-neighbour', 1, 0)`,
    );
    try {
      await inRollback(auth, async (tx) => {
        const one = async (query: SQL) => (await rows<{ id: string }>(tx)(query))[0].id;
        const user = await one(sql`
          insert into users (name, email) values ('Ines Okafor', 'ines@example.test') returning id
        `);
        const ids: Record<string, string> = {
          users: user,
          sessions: await one(sql`
            insert into sessions (expires_at, token, updated_at, user_id)
            values (now() + interval '1 day', 'session-token-fixture', now(), ${user}) returning id
          `),
          accounts: await one(sql`
            insert into accounts (account_id, provider_id, updated_at, user_id)
            values (${user}, 'credential', now(), ${user}) returning id
          `),
          verifications: await one(sql`
            insert into verifications (identifier, value, expires_at)
            values ('verification-fixture', 'value-fixture', now() + interval '1 hour') returning id
          `),
          apikeys: await one(sql`
            insert into apikeys (reference_id, key, created_at, updated_at)
            values (${user}, 'key-hash-fixture', now(), now()) returning id
          `),
          rate_limits: await one(sql`
            insert into rate_limits (key, count, last_request) values ('rate-fixture', 1, 0) returning id
          `),
        };
        expect(Object.keys(ids).sort()).toEqual(authTables);
        for (const table of authTables) {
          const name = sql.identifier(table);
          const own = sql`where id = ${ids[table]}`;
          expect((await tx.execute(sql`select id from ${name} ${own}`)).rowCount, table).toBe(1);
          expect((await tx.execute(sql`update ${name} set id = id ${own}`)).rowCount, table).toBe(
            1,
          );
        }
        for (const table of [...authTables.filter((table) => table !== 'users'), 'users']) {
          const own = sql`where id = ${ids[table]}`;
          expect(
            (await tx.execute(sql`delete from ${sql.identifier(table)} ${own}`)).rowCount,
            table,
          ).toBe(1);
        }
      });
    } finally {
      await neighbour.execute(sql`delete from rate_limits where key = 'rate-neighbour'`);
    }
  });
});
