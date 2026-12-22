import { headers } from 'next/headers';
import { afterEach, beforeEach, vi } from 'vitest';

export const token = '2026-10-13 10:00:00.123456+00';
export const changed = 'Changed elsewhere; reload and try again';
const cookie = 'better-auth.session_token=tok-1';
const me = {
  email: 'ines.owner@example.test',
  tenant: { id: '3f6d2a9e-8b1c-4e7a-9d05-6c2b7e1f4a01', subdomain: 'ines' },
};

export const forged: [string, string][] = [
  ['tenantId', '00000000-0000-4000-8000-000000000000'],
  ['tenant_id', '00000000-0000-4000-8000-000000000000'],
  ['__proto__', '{"admin":true}'],
];

export function form(values: object, extra: [string, string][] = []) {
  const data = new FormData();
  for (const [name, value] of [...Object.entries(values), ...extra]) data.append(name, value);
  return data;
}

export function answer(status: number, body: unknown, meStatus = 200) {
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

export function write(fetch: ReturnType<typeof answer>) {
  const [url, init] = fetch.mock.calls[1] ?? [];
  return {
    url: url?.href,
    method: init?.method,
    body: init?.body,
    headers: new Headers(init?.headers),
  };
}

export function useActionEnv() {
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
}
