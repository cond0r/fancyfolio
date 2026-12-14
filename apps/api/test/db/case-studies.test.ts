import { randomUUID } from 'node:crypto';
import { LIMITS } from '@fancyfolio/contracts';
import { caseStudies, experiences, profiles } from '@fancyfolio/db';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { connect } from '../../../../packages/db/src/client.ts';
import { withTenant } from '../../../../packages/db/src/with-tenant.ts';
import { createTenant, requireWritable, rows } from '../../../../packages/db/test/fixtures.ts';
import type {} from '../../../../packages/db/test/setup.ts';

const { appUrl, authUrl } = inject('db');
const appOrigin = 'http://localhost:3200';
const people = ['eli', 'fay'] as const;
type Person = (typeof people)[number];
const emailOf = (name: Person) => `${name}.cases@example.test`;
vi.stubEnv('DATABASE_URL', appUrl);
vi.stubEnv('AUTH_DATABASE_URL', authUrl);
vi.stubEnv('SIGNUP_ALLOWLIST', people.map(emailOf).join(','));
const { default: api } = await import('../../src/index.ts');

const auth = connect(authUrl);
const app = connect(appUrl);
const session = {} as Record<Person, { id: string; cookie: string }>;
const stale = 'Changed elsewhere; reload and try again';
const path = '/api/v1/me/case-studies';
const meta = {
  slug: 'billing-rewrite',
  title: 'Billing rewrite',
  summary: 'Moved invoicing onto one ledger.',
  experienceId: null as string | null,
  published: false,
};
const block = (type: string, props: object, fields: object) => ({
  format: 1,
  blocks: [{ id: 'b1', type, props, fields }],
});
const paragraph = (text: string) => block('paragraph', {}, { text });

type Study = Omit<typeof meta, 'published'> &
  Record<'id' | 'metaVersion' | 'bodyVersion', string> & { publishedAt: string | null };

function send(method: string, to: string, name: Person | null, body?: unknown, key = randomUUID()) {
  return api.request(to, {
    method,
    headers: {
      'content-type': 'application/json',
      origin: appOrigin,
      ...(name === null ? {} : { cookie: session[name].cookie }),
      'idempotency-key': key,
    },
    body: body === undefined || method === 'GET' ? undefined : JSON.stringify(body),
  });
}

async function create(name: Person, body: unknown = meta): Promise<Study> {
  const res = await send('POST', path, name, body);
  expect(res.status).toBe(201);
  return res.json();
}

function save(name: Person, study: Study, changes: Partial<typeof meta> = {}) {
  const { slug, title, summary, experienceId, publishedAt, metaVersion } = study;
  const published = publishedAt !== null;
  const body = { slug, title, summary, experienceId, published, metaVersion, ...changes };
  return send('PUT', `${path}/${study.id}`, name, body);
}

function saveBody(name: Person, study: Study, body: unknown, key = randomUUID()) {
  const sent = { body, bodyVersion: study.bodyVersion };
  return send('PUT', `${path}/${study.id}/body`, name, sent, key);
}

async function expectRefused(res: Response, status: number, error: string) {
  expect(res.status).toBe(status);
  expect(await res.json()).toEqual({ error, requestId: res.headers.get('x-request-id') });
}

function asUser<T>(name: Person, fn: Parameters<typeof withTenant<T>>[2]) {
  return withTenant({ pool: app }, { kind: 'user', userId: session[name].id }, fn);
}

const json = async (res: Response | Promise<Response>) => (await res).json();
const publicSlugs = async () =>
  (await json(api.request('/api/v1/sites/eli-cases'))).caseStudies.map((card: Study) => card.slug);

beforeAll(async () => {
  requireWritable();
  for (const [i, name] of people.entries()) {
    const ip = `203.0.113.${151 + i}`;
    const body = { name: 'Fixture Person', email: emailOf(name), password: 'pw-cases-7' };
    for (const step of ['sign-up', 'sign-in']) {
      const res = await api.request(`/api/auth/${step}/email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, origin: appOrigin },
        body: JSON.stringify(body),
      });
      expect(res.status).toBe(200);
      const cookie = res.headers
        .getSetCookie()
        .find((line) => line.startsWith('better-auth.session_token='));
      session[name] = { id: (await res.json()).user.id, cookie: cookie?.split(';')[0] ?? '' };
    }
    await createTenant({ pool: app }, session[name].id, `${name}-cases`);
    await asUser(name, (tx, tenantId) =>
      tx.insert(profiles).values({ tenantId: tenantId as string, displayName: name }),
    );
  }
});

beforeEach(async () => {
  for (const name of people) {
    await asUser(name, async (tx) => {
      await tx.delete(caseStudies);
      await tx.delete(experiences);
    });
  }
});

afterAll(async () => {
  const query = rows(drizzle(auth));
  await query(sql`delete from users where email like '%.cases@example.test'`);
  await query(
    sql`delete from rate_limits where key like '203.0.113.15_|%' or key like '%.cases@example.test|%'`,
  );
  await Promise.all([auth.end(), app.end()]);
});

describe('/api/v1/me/case-studies', () => {
  it('keeps a draft off the public site until published, keeps its first publish time, and deletes it', async () => {
    const draft = await create('eli', { ...meta, body: paragraph('<b>x</b>') });
    expect(draft).toMatchObject({
      slug: meta.slug,
      publishedAt: null,
      body: paragraph('<b>x</b>'),
    });
    expect(await publicSlugs()).toEqual([]);
    const published = { ...draft, ...(await json(save('eli', draft, { published: true }))) };
    expect([published.publishedAt, published.bodyVersion]).toEqual([
      expect.any(String),
      draft.bodyVersion,
    ]);
    expect(await publicSlugs()).toEqual([meta.slug]);
    const edited = { ...published, ...(await json(save('eli', published, { title: 'New' }))) };
    expect(edited.publishedAt).toBe(published.publishedAt);
    await expectRefused(await save('eli', published, { title: 'Old' }), 409, stale);
    expect(await json(send('GET', `${path}/${draft.id}`, 'eli'))).toMatchObject({ title: 'New' });
    const hidden = { ...edited, ...(await json(save('eli', edited, { published: false }))) };
    expect([hidden.publishedAt, await publicSlugs()]).toEqual([null, []]);
    const second = await create('eli', { ...meta, slug: 'second', published: true });
    const list = await json(send('GET', path, 'eli'));
    expect(list.map((card: Study) => card.slug)).toEqual([meta.slug, 'second']);
    expect(list[0]).not.toHaveProperty('body');
    const drop = (study: Study, metaVersion = study.metaVersion) =>
      send('DELETE', `${path}/${study.id}`, 'eli', { metaVersion });
    await expectRefused(await drop(second, hidden.metaVersion), 409, stale);
    expect(await json(drop(hidden))).toEqual({ id: hidden.id });
    expect((await send('GET', `${path}/${hidden.id}`, 'eli')).status).toBe(404);
  });

  it.each([
    ['published_at', { published_at: '2020-01-01T00:00:00Z' }],
    ['tenant_id', { tenant_id: randomUUID() }],
    ['source_hash', { source_hash: 'a'.repeat(64) }],
    ['coverUrl', { coverUrl: 'https://example.test/x.png' }],
    [
      'an image src',
      { body: block('image', { src: 'https://x.test/a.png' }, { caption: '', alt: '' }) },
    ],
  ])('refuses a create with %s and writes nothing', async (_, extra) => {
    const res = await send('POST', path, 'eli', { ...meta, ...extra });
    await expectRefused(res, 400, 'Bad request');
    expect(await asUser('eli', (tx) => tx.$count(caseStudies))).toBe(0);
  });

  it('refuses a server-only field on a save, and clears the source hash on an edit', async () => {
    const study = await create('eli');
    await asUser('eli', (tx) => tx.update(caseStudies).set({ sourceHash: 'b'.repeat(64) }));
    await expectRefused(
      await save('eli', study, { publishedAt: 'x' } as never),
      400,
      'Bad request',
    );
    const hashOf = async () =>
      (await asUser('eli', (tx) => tx.select().from(caseStudies)))[0].sourceHash;
    expect(await hashOf()).toBe('b'.repeat(64));
    expect((await save('eli', study, { summary: 'Edited' })).status).toBe(200);
    expect(await hashOf()).toBeNull();
  });

  it('versions the body apart from the metadata, replays a save under its key and publishes without reading the body', async () => {
    const study = await create('eli');
    const key = randomUUID();
    const { bodyVersion } = await json(saveBody('eli', study, paragraph('one'), key));
    expect(bodyVersion).not.toBe(study.bodyVersion);
    expect(await json(saveBody('eli', study, paragraph('one'), key))).toEqual({ bodyVersion });
    await expectRefused(await saveBody('eli', study, paragraph('two')), 409, stale);
    expect(await json(send('GET', `${path}/${study.id}`, 'eli'))).toMatchObject({
      metaVersion: study.metaVersion,
      bodyVersion,
      body: paragraph('one'),
    });
    await asUser('eli', (tx) => tx.execute(sql`update case_studies set body = '{"blocks":[1]}'`));
    expect((await save('eli', study, { published: true })).status).toBe(200);
    await expectRefused(await saveBody('eli', study, paragraph('one'), key), 409, stale);
  });

  it('refuses a taken slug, a foreign or unknown experience and a case study past the cap', async () => {
    const [own, foreign] = await Promise.all(
      people.map(async (name) => {
        const job = { company: 'Acme', role: 'Lead', startsOn: '2021-01-01' };
        const [row] = await asUser(name, (tx, tenantId) =>
          tx
            .insert(experiences)
            .values({ ...job, tenantId: tenantId as string })
            .returning(),
        );
        return row.id;
      }),
    );
    const first = await create('eli', { ...meta, experienceId: own });
    const taken = 'This slug is already used';
    await expectRefused(await send('POST', path, 'eli', meta), 409, taken);
    const other = await create('eli', { ...meta, slug: 'other' });
    await expectRefused(await save('eli', other, { slug: first.slug }), 409, taken);
    await create('fay');
    for (const experienceId of [foreign, randomUUID()]) {
      const res = await send('POST', path, 'eli', { ...meta, slug: 'x', experienceId });
      await expectRefused(res, 400, 'Unknown experience');
    }
    const fill = Array.from({ length: LIMITS.caseStudies - 2 }, (_, i) => ({
      slug: `s${i}`,
      title: 'F',
    }));
    await asUser('eli', (tx, tenantId) =>
      tx.insert(caseStudies).values(fill.map((row) => ({ ...row, tenantId: tenantId as string }))),
    );
    const full = `You can keep at most ${LIMITS.caseStudies} case studies`;
    await expectRefused(await send('POST', path, 'eli', { ...meta, slug: 'y' }), 409, full);
  });

  it('answers 404 for another tenant’s case study on every method and 401 without a session', async () => {
    const study = await create('fay', { ...meta, published: true });
    const item = `/${study.id}`;
    const routes = await Promise.all([
      send('GET', `${path}/${study.id}`, 'eli'),
      save('eli', study, { published: false }),
      saveBody('eli', study, paragraph('taken')),
      send('DELETE', `${path}/${study.id}`, 'eli', { metaVersion: study.metaVersion }),
      ...Object.entries({
        GET: ['', item],
        POST: [''],
        PUT: [item, `${item}/body`],
        DELETE: [item],
      }).flatMap(([method, ats]) => ats.map((at) => send(method, `${path}${at}`, null, {}))),
    ]);
    expect(routes.map((res) => res.status)).toEqual([
      404, 404, 404, 404, 401, 401, 401, 401, 401, 401,
    ]);
    expect(await json(send('GET', `${path}/${study.id}`, 'fay'))).toMatchObject({
      metaVersion: study.metaVersion,
      bodyVersion: study.bodyVersion,
    });
  });
});
