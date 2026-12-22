import { refresh } from 'next/cache';
import { headers } from 'next/headers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ProfileValues, saveProfile } from '@/app/(app)/dashboard/profile/actions.ts';
import { INVALID } from '@/lib/dashboard.ts';

vi.mock('next/headers', () => ({ headers: vi.fn() }));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));

const cookie = 'better-auth.session_token=tok-1';
const token = '2026-10-13 10:00:00.123456+00';
const changed = 'Changed elsewhere; reload and try again';
const me = {
  email: 'ines.owner@example.test',
  tenant: { id: '3f6d2a9e-8b1c-4e7a-9d05-6c2b7e1f4a01', subdomain: 'ines' },
};
const typed: ProfileValues = {
  displayName: 'Pia Lindqvist',
  headline: 'Platform engineer',
  location: 'Bergen',
  bioMd: 'Runs **calm** on-call.',
  links: [
    { label: 'Code', url: 'https://code.example.test/pia' },
    { label: '', url: 'mailto:pia@example.test' },
  ],
};
const start: ProfileValues = { displayName: '', headline: '', location: '', bioMd: '', links: [] };
const previous = { error: null, fieldErrors: {}, values: start };

function form(entries: [string, string][]) {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
}

const filled = form([
  ['displayName', typed.displayName],
  ['headline', typed.headline],
  ['location', typed.location],
  ['bioMd', typed.bioMd],
  ['linkLabel', 'Code'],
  ['linkLabel', ''],
  ['linkLabel', ''],
  ['linkUrl', 'https://code.example.test/pia'],
  ['linkUrl', ''],
  ['linkUrl', 'mailto:pia@example.test'],
  ['updatedAt', token],
  ['avatarUrl', 'https://evil.example.test/a.png'],
  ['tenantId', '00000000-0000-4000-8000-000000000000'],
  ['__proto__', '{"admin":true}'],
]);

function answer(status: number, body: unknown, meStatus = 200) {
  const fetch = vi.fn(async (url: URL, _init: RequestInit) =>
    url.pathname === '/api/v1/me'
      ? Response.json(meStatus === 200 ? me : { error: 'Unauthorized', requestId: 'r1' }, {
          status: meStatus,
        })
      : Response.json(body, { status }),
  );
  vi.stubGlobal('fetch', fetch);
  return fetch;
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

describe('saveProfile', () => {
  it('sends only the contract fields with paired links and the loaded version, then refreshes', async () => {
    const saved = { ...typed, avatarUrl: null, updatedAt: '2026-10-13 10:05:00.5+00' };
    const fetch = answer(200, saved);
    await expect(saveProfile(previous, filled)).resolves.toEqual({
      error: null,
      fieldErrors: {},
      values: typed,
    });
    const [url, init] = fetch.mock.calls[1] ?? [];
    expect(url?.href).toBe('http://127.0.0.1:3201/api/v1/me/profile');
    expect(init?.method).toBe('PUT');
    expect(init?.body).toBe(
      '{"displayName":"Pia Lindqvist","headline":"Platform engineer","location":"Bergen","bioMd":"Runs **calm** on-call.","links":[{"label":"Code","url":"https://code.example.test/pia"},{"label":"","url":"mailto:pia@example.test"}],"updatedAt":"2026-10-13 10:00:00.123456+00"}',
    );
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('keeps the typed values with the API text on a stale version', async () => {
    answer(409, { error: changed, requestId: 'r1' });
    await expect(saveProfile(previous, filled)).resolves.toEqual({
      error: changed,
      fieldErrors: {},
      values: typed,
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('marks the display name and the links on a 400', async () => {
    answer(400, { error: 'Bad request', requestId: 'r1' });
    const refused = form([
      ['displayName', 'x'.repeat(81)],
      ['linkLabel', 'Site'],
      ['linkUrl', 'javascript:alert(1)'],
      ['updatedAt', token],
    ]);
    const state = await saveProfile(previous, refused);
    expect(state.error).toBe(INVALID);
    expect(state.fieldErrors.displayName).toBeDefined();
    expect(state.fieldErrors.links).toBeDefined();
  });

  it('sends an anonymous call to sign-in without a write', async () => {
    const fetch = answer(200, {}, 401);
    await expect(saveProfile(previous, filled)).rejects.toThrow(
      'redirect:/sign-in?next=%2Fdashboard%2Fprofile',
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
