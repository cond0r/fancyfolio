import { LIMITS } from '@fancyfolio/contracts';
import { caseStudies, projects } from '@fancyfolio/db';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { connect } from '../../../../packages/db/src/client.ts';
import { withTenant } from '../../../../packages/db/src/with-tenant.ts';
import { createTenant, requireWritable, rows } from '../../../../packages/db/test/fixtures.ts';
import type {} from '../../../../packages/db/test/setup.ts';

const { appUrl, authUrl } = inject('db');
const appOrigin = 'http://localhost:3200';
const people = ['ivo', 'jun'] as const;
type Person = (typeof people)[number];
const emailOf = (name: Person) => `${name}.search@example.test`;
vi.stubEnv('DATABASE_URL', appUrl);
vi.stubEnv('AUTH_DATABASE_URL', authUrl);
vi.stubEnv('SIGNUP_ALLOWLIST', people.map(emailOf).join(','));
const { default: api } = await import('../../src/index.ts');

const auth = connect(authUrl);
const app = connect(appUrl);
const session = {} as Record<Person, { id: string; cookie: string }>;
const published = '2026-09-01 08:00:00+00';

type Study = {
  slug: string;
  title?: string;
  summary?: string;
  text?: string;
  nested?: string;
  at?: string | null;
};

function asUser<T>(name: Person, fn: Parameters<typeof withTenant<T>>[2]) {
  return withTenant({ pool: app }, { kind: 'user', userId: session[name].id }, fn);
}

function addStudies(name: Person, studies: Study[]) {
  return asUser(name, (tx, tenantId) =>
    tx.insert(caseStudies).values(
      studies.map((study) => ({
        tenantId: tenantId as string,
        slug: study.slug,
        title: study.title ?? 'Untitled',
        summary: study.summary ?? '',
        body: {
          format: 1,
          blocks: [
            { id: 'b0', type: 'paragraph', props: {}, fields: { text: study.text ?? '' } },
            {
              id: 'b1',
              type: 'columns',
              props: {},
              fields: {},
              slots: {
                left: [
                  { id: 'c1', type: 'paragraph', props: {}, fields: { text: study.nested ?? '' } },
                ],
              },
            },
          ],
        },
        publishedAt: study.at === undefined ? published : study.at,
      })),
    ),
  );
}

function addProjects(
  name: Person,
  items: { name: string; description?: string; tags?: string[] }[],
) {
  return asUser(name, (tx, tenantId) =>
    tx.insert(projects).values(items.map((item) => ({ tenantId: tenantId as string, ...item }))),
  );
}

function search(query: string, name: Person | null = null, site = 'ivo-search') {
  return api.request(`/api/v1/sites/${site}/search?${query}`, {
    headers: name === null ? {} : { cookie: session[name].cookie },
  });
}

async function hits(res: Response) {
  expect(res.status).toBe(200);
  const body = await res.json();
  return {
    caseStudies: body.caseStudies.map((hit: { slug: string }) => hit.slug),
    projects: body.projects.map((hit: { name: string }) => hit.name),
  };
}

beforeAll(async () => {
  requireWritable();
  for (const [i, name] of people.entries()) {
    const body = { name: 'Fixture Person', email: emailOf(name), password: 'pw-search-7' };
    for (const step of ['sign-up', 'sign-in']) {
      const res = await api.request(`/api/auth/${step}/email`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': `203.0.113.${161 + i}`,
          origin: appOrigin,
        },
        body: JSON.stringify(body),
      });
      expect(res.status).toBe(200);
      const cookie = res.headers
        .getSetCookie()
        .find((line) => line.startsWith('better-auth.session_token='));
      session[name] = { id: (await res.json()).user.id, cookie: cookie?.split(';')[0] ?? '' };
    }
    await createTenant({ pool: app }, session[name].id, `${name}-search`);
  }
});

beforeEach(async () => {
  for (const name of people) {
    await asUser(name, async (tx) => {
      await tx.delete(caseStudies);
      await tx.delete(projects);
    });
  }
});

afterAll(async () => {
  const query = rows(drizzle(auth));
  await query(sql`delete from users where email like '%.search@example.test'`);
  await query(
    sql`delete from rate_limits where key like '203.0.113.16_|%' or key like '%.search@example.test|%'`,
  );
  await Promise.all([auth.end(), app.end()]);
});

describe('GET /api/v1/sites/:key/search', () => {
  it('finds published rows of this site through each searched field, case studies first', async () => {
    await addStudies('ivo', [
      { slug: 'by-title', title: 'Ledger migration' },
      { slug: 'by-summary', summary: 'A ledger for invoices', at: '2026-10-01 08:00:00+00' },
      { slug: 'by-body', text: 'We moved the ledger.', at: '2026-08-01 08:00:00+00' },
      { slug: 'by-slot', nested: 'Ledger in a column', at: '2026-07-01 08:00:00+00' },
      { slug: 'draft', title: 'Ledger draft', at: null },
      { slug: 'other', title: 'Payroll' },
    ]);
    await addProjects('ivo', [
      { name: 'Described', description: 'A ledger tool' },
      { name: 'Tagged', tags: ['ledger'] },
      { name: 'Unrelated', description: 'Payroll' },
    ]);
    await addStudies('jun', [{ slug: 'foreign', title: 'Ledger elsewhere' }]);
    const res = await search('q=ledger');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const found = await hits(res);
    expect(found.caseStudies).toEqual(['by-summary', 'by-title', 'by-body', 'by-slot']);
    expect(found.projects.toSorted()).toEqual(['Described', 'Tagged']);
    expect(await hits(await search('q=ledger', 'ivo'))).toEqual(found);
  });

  it.each([
    [15, 10, 15, 5],
    [25, 10, 20, 0],
  ])('caps %i case studies and %i projects at %i + %i hits', async (studies, items, cs, ps) => {
    await addStudies(
      'ivo',
      Array.from({ length: studies }, (_, i) => ({ slug: `ledger-${i}`, title: 'Ledger' })),
    );
    await addProjects(
      'ivo',
      Array.from({ length: items }, (_, i) => ({ name: `Ledger ${i}` })),
    );
    const found = await hits(await search('q=ledger'));
    expect([found.caseStudies.length, found.projects.length]).toEqual([cs, ps]);
    expect(cs + ps).toBeLessThanOrEqual(LIMITS.searchResults);
  });

  it.each([
    ["' OR '1'='1", []],
    ['ledger & !(secret | zzz) <-> :*', []],
  ])('answers %j with at most the published row', async (q, expected) => {
    await addStudies('ivo', [
      { slug: 'ledger', title: 'Ledger' },
      { slug: 'secret', title: 'Ledger secret', at: null },
    ]);
    const found = await hits(await search(`q=${encodeURIComponent(q)}`));
    expect(found.caseStudies).toEqual(expected);
  });

  it('accepts exactly the query limit, an undecodable escape and extra parameters', async () => {
    await addStudies('ivo', [{ slug: 'ledger', title: 'Ledger' }]);
    expect((await search(`q=${'a'.repeat(LIMITS.searchQuery)}`)).status).toBe(200);
    expect((await search('q=ledger%zz')).status).toBe(200);
    expect((await hits(await search('q=ledger&page=2&q2=x'))).caseStudies).toEqual(['ledger']);
  });

  it.each([
    ['no q', 'page=1'],
    ['an empty q', 'q='],
    ['a q over the limit', `q=${'a'.repeat(LIMITS.searchQuery + 1)}`],
    ['two q values', 'q=a&q=b'],
    ['a control character', 'q=a%00b'],
  ])('refuses %s with 400', async (_, query) => {
    const res = await search(query);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: 'Bad request',
      requestId: res.headers.get('x-request-id'),
    });
  });

  it('answers 404 for an unknown site key', async () => {
    expect((await search('q=ledger', null, 'nobody-search')).status).toBe(404);
  });
});
