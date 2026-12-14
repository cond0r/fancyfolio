import { randomUUID } from 'node:crypto';
import { eq, type SQL, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, inject, it } from 'vitest';
import { connect } from '../src/client.ts';
import { caseStudies, experiences } from '../src/schema/content.ts';
import { type TenantTransaction, withTenant } from '../src/with-tenant.ts';
import { createTenant, createUser, deleteUsers, requireWritable } from './fixtures.ts';

const { appUrl, authUrl } = inject('db');
const app = connect(appUrl);
const auth = connect(authUrl);
const owner = { userId: '', tenantId: '' };
const versions = {
  bodyVersion: caseStudies.bodyVersion,
  metaVersion: caseStudies.metaVersion,
  saveKey: caseStudies.saveKey,
};
const asOwner = <T>(fn: (tx: TenantTransaction) => Promise<T>) =>
  withTenant({ pool: app }, { kind: 'user', userId: owner.userId }, (tx) => fn(tx));

async function insertStudy(extra: Record<string, unknown> = {}) {
  const values = { tenantId: owner.tenantId, slug: `s-${randomUUID()}`, title: 'Probe', ...extra };
  const [row] = await asOwner((tx) =>
    tx
      .insert(caseStudies)
      .values(values)
      .returning({ id: caseStudies.id, ...versions }),
  );
  return row;
}

const versionsAfter = (id: string, run: (tx: TenantTransaction) => Promise<unknown>) =>
  asOwner(async (tx) => {
    await run(tx);
    const [row] = await tx.select(versions).from(caseStudies).where(eq(caseStudies.id, id));
    return row;
  });
const updated = (id: string, set: SQL) =>
  versionsAfter(id, (tx) => tx.execute(sql`update case_studies set ${set} where id = ${id}`));

beforeAll(async () => {
  requireWritable();
  owner.userId = await createUser(auth, 'Version Owner', 'versions@example.test');
  owner.tenantId = await createTenant({ pool: app }, owner.userId, 'versions-owner');
});

afterAll(async () => {
  await deleteUsers(auth, [owner.userId]);
  await Promise.all([app.end(), auth.end()]);
});

it.each([
  ['body', sql`body = '{"format":1,"blocks":[{"id":"a"}]}'`, true, false],
  ['slug', sql`slug = 'renamed'`, false, true],
  ['published_at', sql`published_at = now()`, false, true],
  ['body_md only', sql`body_md = 'old field'`, false, false],
])('renews only the version a change to %s belongs to', async (_, set, body, meta) => {
  const before = await insertStudy();
  const after = await updated(before.id, set);
  const renewed = [
    after.bodyVersion !== before.bodyVersion,
    after.metaVersion !== before.metaVersion,
  ];
  expect(renewed).toEqual([body, meta]);
});

it('assigns the versions itself and keeps a save key only on the update that sets it', async () => {
  const forged = randomUUID();
  const row = await insertStudy({ bodyVersion: forged, metaVersion: forged, saveKey: forged });
  expect([row.bodyVersion, row.metaVersion, row.saveKey]).not.toContain(forged);
  const { id, ...assigned } = row;
  const set = sql`body_version = ${forged}, meta_version = ${forged}`;
  expect(await updated(id, set)).toEqual(assigned);
  expect((await updated(id, sql`save_key = ${forged}`)).saveKey).toBe(forged);
  expect((await updated(id, sql`title = 'Published'`)).saveKey).toBeNull();
});

it('renews only the meta version when deleting the linked experience nulls the link', async () => {
  const job = { tenantId: owner.tenantId, company: 'Acme', role: 'Lead', startsOn: '2021-01-01' };
  const [{ id: jobId }] = await asOwner((tx) => tx.insert(experiences).values(job).returning());
  const before = await insertStudy({ experienceId: jobId });
  const after = await versionsAfter(before.id, (tx) =>
    tx.delete(experiences).where(eq(experiences.id, jobId)),
  );
  expect(after.bodyVersion).toBe(before.bodyVersion);
  expect(after.metaVersion).not.toBe(before.metaVersion);
});
