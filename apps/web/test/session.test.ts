import { readFileSync } from 'node:fs';
import { headers } from 'next/headers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callApi, getMe, requireMe, requireOwner } from '@/lib/session.ts';

vi.mock('next/headers', () => ({ headers: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));

const me = {
  email: 'ines.owner@example.test',
  tenant: { id: '3f6d2a9e-8b1c-4e7a-9d05-6c2b7e1f4a01', subdomain: 'ines' },
};
const own = { origin: 'http://localhost:3200', 'x-forwarded-host': 'fancyfolio.test' };
const sent = { cache: 'no-store', redirect: 'error', signal: expect.any(AbortSignal) };

function browser(h: Record<string, string>) {
  vi.mocked(headers).mockResolvedValue(new Headers(h) as never);
}

function answer(status: number, body: unknown) {
  const fetch = vi.fn(async (_url: URL, _init: RequestInit) => Response.json(body, { status }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

beforeEach(() => {
  vi.stubEnv('API_URL', 'http://127.0.0.1:3201');
  vi.stubEnv('ROOT_DOMAIN', 'fancyfolio.test');
  vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3200');
  browser({});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('callApi', () => {
  it('forwards only the browser cookie, uncached and never following a redirect', async () => {
    const cookie = 'better-auth.session_token=tok-1; probe=1';
    browser({
      cookie,
      'x-forwarded-for': '192.0.2.9',
      authorization: 'Bearer x',
      host: 'evil.test',
    });
    const fetch = answer(200, {});
    await callApi('/api/v1/me');
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url?.href).toBe('http://127.0.0.1:3201/api/v1/me');
    expect(init).toEqual({ method: 'GET', body: undefined, headers: { cookie, ...own }, ...sent });
  });

  it.each([
    ['keeps the caller headers and sends no cookie without one', {}, {}],
    [
      'replaces a caller cookie with the browser one',
      { cookie: 'better-auth.session_token=tok-1' },
      { cookie: 'better-auth.session_token=tok-1' },
    ],
  ])('%s', async (_name, from, cookie) => {
    browser(from);
    const fetch = answer(201, {});
    const body = '{"subdomain":"lena"}';
    await callApi('/api/v1/tenants', {
      method: 'POST',
      body,
      headers: { 'content-type': 'application/json', Cookie: 'forged=1', origin: 'https://x.test' },
    });
    expect(fetch.mock.calls[0]?.[1]).toEqual({
      method: 'POST',
      body,
      headers: { 'content-type': 'application/json', ...cookie, ...own },
      ...sent,
    });
  });

  it('reads the request before the env, so a prerender postpones without BETTER_AUTH_URL', async () => {
    vi.stubEnv('BETTER_AUTH_URL', undefined);
    const postponed = new Error('postponed');
    vi.mocked(headers).mockRejectedValueOnce(postponed);
    await expect(callApi('/api/v1/me')).rejects.toBe(postponed);
  });
});

describe('getMe', () => {
  it.each([
    [200, me, me],
    [200, { ...me, tenant: null }, { ...me, tenant: null }],
    [401, { error: 'Unauthorized', requestId: 'r1' }, null],
  ])('answers %i as the signed-in user or null', async (status, body, expected) => {
    answer(status, body);
    await expect(getMe()).resolves.toEqual(expected);
  });

  it.each([403, 404, 500, 503])('throws on %i', async (status) => {
    answer(status, { error: 'x', requestId: 'r1' });
    await expect(getMe()).rejects.toThrow(`The session read answered ${status}`);
  });

  it('refuses a body with a field the contract does not name', async () => {
    answer(200, { ...me, userId: 'u1' });
    await expect(getMe()).rejects.toThrow();
  });

  it('passes a network error on', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    await expect(getMe()).rejects.toThrow('fetch failed');
  });
});

describe('requireMe and requireOwner', () => {
  it('send a signed-out visitor to sign-in with the return path', async () => {
    answer(401, { error: 'Unauthorized', requestId: 'r1' });
    await expect(requireMe('/dashboard/profile')).rejects.toThrow(
      'redirect:/sign-in?next=%2Fdashboard%2Fprofile',
    );
    await expect(requireOwner('/dashboard')).rejects.toThrow('redirect:/sign-in?next=%2Fdashboard');
  });

  it('sends a user without a tenant to onboarding', async () => {
    answer(200, { ...me, tenant: null });
    await expect(requireMe('/onboarding')).resolves.toEqual({ ...me, tenant: null });
    await expect(requireOwner('/dashboard')).rejects.toThrow('redirect:/onboarding');
  });

  it('answers the owner with the tenant', async () => {
    answer(200, me);
    await expect(requireOwner('/dashboard')).resolves.toEqual(me);
  });

  it('never runs inside a cache', () => {
    const source = readFileSync(new URL('../lib/session.ts', import.meta.url), 'utf8');
    expect(source).not.toContain('use cache');
  });
});
