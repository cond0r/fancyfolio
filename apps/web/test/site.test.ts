import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serializeJsonLd } from '../lib/serialize-json-ld.ts';
import { pageMetadata, personJsonLd } from '../lib/site-meta.ts';

const cache = vi.hoisted(() => ({ life: [] as string[], tags: [] as string[] }));

vi.mock('next/cache', () => ({
  cacheLife: (profile: string) => cache.life.push(profile),
  cacheTag: (...tags: string[]) => cache.tags.push(...tags),
}));

const { default: SiteHome, generateMetadata } = await import('../app/sites/[site]/page.tsx');

const tenantId = '7d1f0a52-3c4b-4e7a-9a51-2f6c8d0e1b93';
const profile = { displayName: 'Ines Duarte', headline: 'Platform engineer', location: 'Porto' };
const bundle = {
  tenantId,
  subdomain: 'ines',
  domain: null,
  profile: { ...profile, bioMd: '', avatarUrl: null, links: [] },
  experiences: [],
  projects: [],
  caseStudies: [],
};

function answer(status: number, body: unknown) {
  const fetch = vi.fn(async (_url: URL, _init: RequestInit) => Response.json(body, { status }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const render = (site: string) => SiteHome({ params: Promise.resolve({ site }) });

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

describe('the site home', () => {
  it('renders the profile header from the uncached API read, tagged by site and tenant', async () => {
    const fetch = answer(200, bundle);
    expect(renderToStaticMarkup(await render('ines.example'))).toBe(
      '<main class="py-24"><div class="mx-auto max-w-3xl px-6"><header><h1 class="text-4xl font-semibold tracking-tight">Ines Duarte</h1><p class="mt-4 text-lg text-neutral-600">Platform engineer</p><p class="mt-1 text-neutral-500">Porto</p></header></div><script type="application/ld+json">{"@context":"https://schema.org","@type":"Person","name":"Ines Duarte","jobTitle":"Platform engineer","url":"https://ines.fancyfolio.test/"}</script></main>',
    );
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url?.href).toBe('http://127.0.0.1:3201/api/v1/sites/ines.example');
    expect(init).toMatchObject({
      cache: 'no-store',
      signal: expect.any(AbortSignal),
      headers: { 'x-forwarded-host': 'fancyfolio.test' },
    });
    expect(cache).toEqual({ life: ['site'], tags: ['site:ines.example', `tenant:${tenantId}`] });
  });

  it('names a fresh profile by its subdomain and links its profile links through safeHref', async () => {
    const links = [
      { label: 'Code', url: 'https://code.example.test/ines' },
      { label: '<b>x</b>', url: 'javascript:alert(1)' },
    ];
    answer(200, { ...bundle, profile: { ...bundle.profile, displayName: '', links } });
    expect(renderToStaticMarkup(await render('ines'))).toBe(
      '<main class="py-24"><div class="mx-auto max-w-3xl px-6"><header><h1 class="text-4xl font-semibold tracking-tight">ines</h1><p class="mt-4 text-lg text-neutral-600">Platform engineer</p><p class="mt-1 text-neutral-500">Porto</p><ul class="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm"><li><a href="https://code.example.test/ines" rel="nofollow ugc" class="underline underline-offset-2">Code</a></li><li>&lt;b&gt;x&lt;/b&gt;</li></ul></header></div><script type="application/ld+json">{"@context":"https://schema.org","@type":"Person","name":"ines","jobTitle":"Platform engineer","url":"https://ines.fancyfolio.test/","sameAs":["https://code.example.test/ines"]}</script></main>',
    );
  });

  it.each([
    ['_', []],
    ['api', []],
    ['Ines', []],
    ['vera', ['site:vera']],
  ])('answers not found for %j, caching %j under the site profile', async (site, tags) => {
    const fetch = answer(404, { error: 'not_found' });
    await expect(render(site)).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
    expect(fetch).toHaveBeenCalledTimes(tags.length);
    expect(cache).toEqual({ life: tags.length ? ['site'] : [], tags });
  });

  it.each([
    [500, { error: 'internal', detail: 'ECONNREFUSED 10.0.0.5' }, 'Site read failed: 500'],
    [200, { ...bundle, tenantId: 7 }, 'Site read failed: malformed bundle'],
  ])('throws a generic error when the API answers %i with %j', async (status, body, message) => {
    answer(status, body);
    await expect(render('ines')).rejects.toThrow(new Error(message));
  });

  it.each([
    [200, 'Platform engineer', ['Ines Duarte', 'Platform engineer']],
    [200, '', ['Ines Duarte', 'Portfolio of Ines Duarte']],
    [404, '', [undefined, undefined]],
  ])(
    'titles the home when the API answers %i with headline %j',
    async (status, headline, named) => {
      answer(status, { ...bundle, profile: { ...bundle.profile, headline } });
      const metadata = await generateMetadata({ params: Promise.resolve({ site: 'ines' }) });
      expect([metadata.title, metadata.description]).toEqual(named);
    },
  );

  it.each([undefined, 'ftp://127.0.0.1'])('refuses API_URL=%j before any read', async (value) => {
    const fetch = answer(200, bundle);
    vi.stubEnv('API_URL', value);
    await expect(render('ines')).rejects.toThrow('Invalid environment: API_URL');
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('pageMetadata', () => {
  it('sets title, description, canonical URL, OpenGraph and Twitter tags from one URL', () => {
    const url = 'https://ines.example/case-studies/billing-rewrite';
    const site = { ...bundle, domain: 'ines.example' };
    expect(pageMetadata(site, '/case-studies/billing-rewrite', 'Billing', 'A rewrite')).toEqual({
      title: 'Billing',
      description: 'A rewrite',
      alternates: { canonical: url },
      openGraph: {
        type: 'website',
        url,
        title: 'Billing',
        description: 'A rewrite',
        siteName: 'Ines Duarte',
      },
      twitter: { card: 'summary', title: 'Billing', description: 'A rewrite' },
    });
  });
});

describe('personJsonLd', () => {
  it('describes the person with https profile links only', () => {
    const links = [
      { label: 'Code', url: 'https://code.example.test/ines' },
      { label: 'Email', url: 'mailto:ines@example.test' },
      { label: 'Bad', url: 'javascript:alert(1)' },
      { label: 'Plain', url: 'http://example.test/' },
      { label: 'Login', url: 'https://ines:secret@example.test/' },
    ];
    const site = { ...bundle, domain: 'ines.example', profile: { ...bundle.profile, links } };
    expect(serializeJsonLd(personJsonLd(site))).toBe(
      '{"@context":"https://schema.org","@type":"Person","name":"Ines Duarte","jobTitle":"Platform engineer","url":"https://ines.example/","sameAs":["https://code.example.test/ines"]}',
    );
  });

  it('leaves out an empty job title and an empty link list', () => {
    const site = { ...bundle, profile: { ...bundle.profile, headline: '' } };
    expect(serializeJsonLd(personJsonLd(site))).toBe(
      '{"@context":"https://schema.org","@type":"Person","name":"Ines Duarte","url":"https://ines.fancyfolio.test/"}',
    );
  });
});
