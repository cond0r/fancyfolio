import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cache = vi.hoisted(() => ({ life: [] as string[], tags: [] as string[] }));

vi.mock('next/cache', () => ({
  cacheLife: (profile: string) => cache.life.push(profile),
  cacheTag: (...tags: string[]) => cache.tags.push(...tags),
}));

const { getCaseStudy } = await import('../lib/api.ts');

const tenantId = '3f6d2a9e-8b1c-4e7a-9d05-6c2b7e1f4a01';
const study = {
  slug: 'billing-rewrite',
  title: 'Rewriting billing without downtime',
  summary: 'Two million invoices moved to a new ledger.',
  coverUrl: null,
  experienceId: null,
  publishedAt: '2026-03-04 10:00:00+00',
  updatedAt: '2026-03-04 10:00:00+00',
  body: { blocks: [] },
};

function answer(status: number, body: unknown) {
  const fetch = vi.fn(async (_url: URL, _init: RequestInit) => Response.json(body, { status }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

beforeEach(() => {
  vi.stubEnv('API_URL', 'http://127.0.0.1:3201');
  vi.stubEnv('ROOT_DOMAIN', 'fancyfolio.test');
  cache.life.length = 0;
  cache.tags.length = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('getCaseStudy', () => {
  it('reads one published case study uncached, tagged by site and tenant', async () => {
    const fetch = answer(200, study);
    expect(await getCaseStudy('ines.example', tenantId, 'billing-rewrite')).toEqual(study);
    const [url] = fetch.mock.calls[0] ?? [];
    expect(url?.href).toBe(
      'http://127.0.0.1:3201/api/v1/sites/ines.example/case-studies/billing-rewrite',
    );
    expect(cache).toEqual({ life: ['site'], tags: ['site:ines.example', `tenant:${tenantId}`] });
  });

  it('caches a missing or unpublished slug as null under the tenant tag', async () => {
    answer(404, { error: 'not_found' });
    expect(await getCaseStudy('ines', tenantId, 'draft-notes')).toBeNull();
    expect(cache).toEqual({ life: ['site'], tags: ['site:ines', `tenant:${tenantId}`] });
  });

  it.each([
    ['..', 'billing-rewrite'],
    ['ines', '..'],
  ])('refuses key %j with slug %j before any read', async (key, slug) => {
    const fetch = answer(200, study);
    expect(await getCaseStudy(key, tenantId, slug)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    expect(cache).toEqual({ life: [], tags: [] });
  });

  it.each([
    [429, { error: 'rate_limited' }, 'Case study read failed: 429'],
    [200, { ...study, tenantId }, 'Case study read failed: malformed case study'],
  ])('throws a generic error when the API answers %i with %j', async (status, body, message) => {
    answer(status, body);
    await expect(getCaseStudy('ines', tenantId, 'billing-rewrite')).rejects.toThrow(
      new Error(message),
    );
  });
});
