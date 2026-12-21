import { refresh } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ClaimState, claimSubdomain } from '@/app/(app)/onboarding/actions.ts';

vi.mock('next/headers', () => ({ headers: vi.fn() }));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));

const INVALID =
  'Use 3 to 32 lower-case letters, digits and inner hyphens. Some names are reserved.';
const FAILED = 'Could not create your site. Try again.';
const cookie = 'better-auth.session_token=tok-1';
const start: ClaimState = { error: null, subdomain: '' };
const tenant = { id: '6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a04', subdomain: 'lena' };

function form(entries: [string, string | File][]) {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
}

function answer(status: number, body: unknown) {
  const fetch = vi.fn(async (_url: URL, _init: RequestInit) =>
    typeof body === 'string' ? new Response(body, { status }) : Response.json(body, { status }),
  );
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function claim(subdomain: string) {
  return claimSubdomain(start, form([['subdomain', subdomain]]));
}

beforeEach(() => {
  vi.stubEnv('API_URL', 'http://127.0.0.1:3201');
  vi.stubEnv('ROOT_DOMAIN', 'fancyfolio.test');
  vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3200');
  vi.mocked(headers).mockResolvedValue(new Headers({ cookie }) as never);
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('claimSubdomain', () => {
  it('posts only the typed subdomain with the browser cookie', async () => {
    const fetch = answer(201, tenant);
    const forged: [string, string][] = [
      ['subdomain', 'lena'],
      ['id', 'x'],
      ['ownerId', 'x'],
      ['owner_id', 'x'],
      ['tenant_id', 'x'],
      ['__proto__', 'x'],
    ];
    await expect(claimSubdomain(start, form(forged))).rejects.toThrow('redirect:/dashboard');
    expect(refresh).toHaveBeenCalledTimes(1);
    const refreshed = vi.mocked(refresh).mock.invocationCallOrder[0] ?? Infinity;
    const redirected = vi.mocked(redirect).mock.invocationCallOrder[0] ?? -Infinity;
    expect(refreshed).toBeLessThan(redirected);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url?.href).toBe('http://127.0.0.1:3201/api/v1/tenants');
    expect(init).toEqual({
      method: 'POST',
      body: '{"subdomain":"lena"}',
      headers: {
        'content-type': 'application/json',
        cookie,
        origin: 'http://localhost:3200',
        'x-forwarded-host': 'fancyfolio.test',
      },
      cache: 'no-store',
      redirect: 'error',
      signal: expect.any(AbortSignal),
    });
  });

  it('sends a signed-out visitor to sign-in and back to onboarding on 401', async () => {
    answer(401, { error: 'Unauthorized', requestId: 'r1' });
    await expect(claim('lena')).rejects.toThrow('redirect:/sign-in?next=%2Fonboarding');
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each([
    ['a 400', () => answer(400, { error: 'Bad request', requestId: 'r1' }), INVALID],
    [
      'a 409 with the API text',
      () => answer(409, { error: 'This subdomain is taken', requestId: 'r1' }),
      'This subdomain is taken',
    ],
    ['a 409 outside the error contract', () => answer(409, '<html>'), FAILED],
    ['a 500', () => answer(500, { error: 'Internal error', requestId: 'r1' }), FAILED],
    [
      'a network error',
      () => vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed'))),
      FAILED,
    ],
    ['a 201 outside the contract', () => answer(201, { id: 'x' }), FAILED],
  ])('shows the outcome without refreshing on %s', async (_name, stub, error) => {
    stub();
    await expect(claim('lena')).resolves.toEqual({ error, subdomain: 'lena' });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('sends an empty subdomain when the field is a file', async () => {
    const fetch = answer(400, { error: 'Bad request', requestId: 'r1' });
    const file = new File(['lena'], 'lena.txt');
    await expect(claimSubdomain(start, form([['subdomain', file]]))).resolves.toEqual({
      error: INVALID,
      subdomain: '',
    });
    expect(fetch.mock.calls[0]?.[1]?.body).toBe('{"subdomain":""}');
  });
});
