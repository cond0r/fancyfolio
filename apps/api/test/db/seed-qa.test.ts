import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { connect } from '../../../../packages/db/src/client.ts';
import { requireWritable, rows } from '../../../../packages/db/test/fixtures.ts';
import type {} from '../../../../packages/db/test/setup.ts';

const { appUrl, authUrl, ownerUrl } = inject('db');
const QA_PASSWORD = 'qa-password-for-tests-7';
const local = { DATABASE_URL: appUrl, AUTH_DATABASE_URL: authUrl };
for (const [name, url] of Object.entries(local)) vi.stubEnv(name, url);
vi.stubEnv('SIGNUP_ALLOWLIST', '');
const { seedQa } = await import('../../scripts/seed-qa.ts');
const { default: api } = await import('../../src/index.ts');

const authPool = connect(authUrl);
const ownerPool = connect(ownerUrl);
const asOwner = rows(drizzle(ownerPool));

function snapshot() {
  return asOwner(sql`
    select t.subdomain, u.email,
      (select count(*)::int from experiences e where e.tenant_id = t.id) as experiences,
      (select count(*)::int from case_studies c where c.tenant_id = t.id) as case_studies,
      (select count(*)::int from case_studies c where c.tenant_id = t.id and c.published_at is not null) as published,
      (select count(*)::int from projects j where j.tenant_id = t.id) as projects,
      (select count(*)::int from sessions s where s.user_id = u.id) as sessions,
      (select p.updated_at::text from profiles p where p.tenant_id = t.id) as profile_version,
      (select string_agg(id::text, ',' order by id) from case_studies c where c.tenant_id = t.id) as rows
    from users u join tenants t on t.owner_id = u.id
    where u.email like 'qa-%@example.test' order by t.subdomain
  `);
}

const counts = [
  {
    subdomain: 'ines',
    email: 'qa-owner@example.test',
    experiences: 2,
    case_studies: 2,
    published: 1,
    projects: 1,
    sessions: 0,
  },
  {
    subdomain: 'noor',
    email: 'qa-other@example.test',
    experiences: 1,
    case_studies: 1,
    published: 1,
    projects: 1,
    sessions: 0,
  },
];

beforeAll(requireWritable);

afterAll(async () => {
  const auth = rows(drizzle(authPool));
  await auth(sql`delete from users where email like 'qa-%@example.test'`);
  await auth(sql`delete from rate_limits where key like '192.0.2.200|%'`);
  await Promise.all([authPool.end(), ownerPool.end()]);
});

describe('pnpm db:seed:qa', () => {
  let first: Record<string, unknown>[] = [];

  it('creates both QA users with their sites and content although the env allowlist is empty', async () => {
    await seedQa({ QA_PASSWORD });
    first = await snapshot();
    expect(first).toMatchObject(counts);
  });

  it('leaves the same rows when it runs again', async () => {
    await seedQa({ QA_PASSWORD });
    expect(await snapshot()).toEqual(first);
  });

  it('leaves a user who signs in with QA_PASSWORD through the API', async () => {
    const res = await api.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '192.0.2.200' },
      body: JSON.stringify({ email: 'qa-owner@example.test', password: QA_PASSWORD }),
    });
    expect(res.status).toBe(200);
    const me = await api.request('/api/v1/me', {
      headers: { cookie: res.headers.getSetCookie()[0].split(';')[0] },
    });
    expect(await me.json()).toMatchObject({
      email: 'qa-owner@example.test',
      tenant: { subdomain: 'ines' },
    });
  });

  it('refuses another password for an existing QA user and changes nothing', async () => {
    const before = await snapshot();
    await expect(seedQa({ QA_PASSWORD: 'another-qa-password-9' })).rejects.toThrow(
      'Refused: qa-owner@example.test exists with another password',
    );
    expect(await snapshot()).toEqual(before);
  });

  it.each([{}, { QA_PASSWORD: 'short-pw' }])(
    'refuses a missing or short QA_PASSWORD',
    async (source) => {
      await expect(seedQa(source)).rejects.toThrow(/^Invalid environment: QA_PASSWORD/);
    },
  );

  it.each(Object.entries(local))('refuses a remote %s before connecting', async (name, url) => {
    vi.resetModules();
    vi.stubEnv(name, 'postgres://ff_app:pw@db.example.test:6543/postgres');
    const remote = await import('../../scripts/seed-qa.ts');
    await expect(remote.seedQa({ QA_PASSWORD })).rejects.toThrow(
      'Refused: the QA seed writes only to a local database',
    );
    vi.stubEnv(name, url);
  });
});
