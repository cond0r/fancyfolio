import { refresh } from 'next/cache';
import { headers } from 'next/headers';
import * as v from 'valibot';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FAILED,
  field,
  fieldList,
  INVALID,
  isItemId,
  NOT_FOUND,
  readOwned,
  writeForm,
} from '@/lib/dashboard.ts';

vi.mock('next/headers', () => ({ headers: vi.fn() }));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));

const cookie = 'better-auth.session_token=tok-1';
const changed = 'Changed elsewhere; reload and try again';
const me = {
  email: 'ines.owner@example.test',
  tenant: { id: '3f6d2a9e-8b1c-4e7a-9d05-6c2b7e1f4a01', subdomain: 'ines' },
};
const request = v.strictObject({
  name: v.pipe(v.string(), v.maxLength(3)),
  tags: v.array(v.pipe(v.string(), v.minLength(1))),
});
const response = v.strictObject({ id: v.string() });
const put = {
  page: '/dashboard/things',
  method: 'PUT',
  path: '/api/v1/me/things/1',
  body: { name: 'abcd', tags: ['', 'ok'] },
  request,
  response,
} as const;
const ok = { error: null, fieldErrors: {} };
const key = 'c0ffee00-0000-4000-8000-000000000001';
const things = v.array(response);

function apiError(error: string) {
  return { error, requestId: 'r1' };
}

function fail(error: string, fieldErrors = {}) {
  return { error, fieldErrors };
}

const badRequest = apiError('Bad request');

function answer(status: number, body: unknown, meStatus: number | Error = 200) {
  const fetch = vi.fn(async (url: URL, _init: RequestInit) => {
    if (url.pathname === '/api/v1/me') {
      if (meStatus instanceof Error) throw meStatus;
      return Response.json(meStatus === 200 ? me : apiError('Unauthorized'), { status: meStatus });
    }
    if (body instanceof Error) throw body;
    if (body instanceof Response) return body;
    return typeof body === 'string'
      ? new Response(body, { status })
      : Response.json(body, { status });
  });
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
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('writeForm', () => {
  it('sends only the given body with the cookie after the owner check, then refreshes', async () => {
    const log = vi.spyOn(console, 'error');
    const fetch = answer(200, { id: 't1' });
    await expect(writeForm(put)).resolves.toEqual(ok);
    expect(log).not.toHaveBeenCalled();
    const [url, init] = fetch.mock.calls[1] ?? [];
    expect(url?.pathname).toBe('/api/v1/me/things/1');
    expect(init).toMatchObject({
      method: 'PUT',
      body: '{"name":"abcd","tags":["","ok"]}',
      headers: { 'content-type': 'application/json', cookie },
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it.each([
    [201, ok],
    [200, fail(FAILED)],
  ])('a create with its idempotency key succeeds only on 201 (got %i)', async (status, result) => {
    const fetch = answer(status, { id: 't1' });
    await expect(writeForm({ ...put, method: 'POST', idempotencyKey: key })).resolves.toEqual(
      result,
    );
    const sent = fetch.mock.calls[1]?.[1]?.headers as Record<string, string>;
    expect(sent['idempotency-key']).toBe(key);
    expect(refresh).toHaveBeenCalledTimes(status === 201 ? 1 : 0);
  });

  it.each([
    [
      'a 400 names the refused fields from the request contract',
      400,
      badRequest,
      put.body,
      fail(INVALID, {
        name: 'Invalid length: Expected <=3 but received 4',
        tags: 'Invalid length: Expected >=1 but received 0',
      }),
    ],
    ['a 400 on a valid body', 400, badRequest, { name: 'abc', tags: [] }, fail(INVALID)],
    ['a 404', 404, apiError('Not found'), put.body, fail(NOT_FOUND)],
    ['a 409 with the API text', 409, apiError(changed), put.body, fail(changed)],
    ['a 409 outside the error contract', 409, '<html>', put.body, fail(FAILED)],
    ['a 500', 500, apiError('Internal error'), put.body, fail(FAILED)],
    ['a network error on the write', 200, new TypeError('fetch failed'), put.body, fail(FAILED)],
    ['a 200 outside the response contract', 200, { id: 't1', extra: 1 }, put.body, fail(FAILED)],
  ])('maps %s without refreshing', async (_name, status, apiBody, body, result) => {
    answer(status, apiBody);
    await expect(writeForm({ ...put, body })).resolves.toEqual(result);
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each([
    '/api/v1/me/../tenants',
    '/api/v1/me/%2e%2e/tenants',
    '/api/v1/me/things/../projects',
    '/api/v1/members',
  ] as const)('logs and sends nothing for the path %s', async (path) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetch = answer(200, { id: 't1' });
    await expect(writeForm({ ...put, path })).resolves.toEqual(fail(FAILED));
    expect(fetch).not.toHaveBeenCalled();
    expect(log.mock.calls.map(([line]) => JSON.parse(line))).toEqual([
      { event: 'dashboard-write-failed', method: 'PUT', path, error: 'Error' },
    ]);
  });

  const timeout = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
  const refused = Object.assign(new Error('connect'), { code: 'ECONNREFUSED' });
  const unreachable = new TypeError(`fetch failed for ${cookie}`, { cause: refused });
  const stalled = new ReadableStream({ pull: (stream) => stream.error(timeout) });
  it.each([
    ['times out', timeout, 200, { error: 'TimeoutError' }],
    ['times out in the answer body', new Response(stalled), 200, { error: 'TimeoutError' }],
    ['cannot reach the API', unreachable, 200, { error: 'TypeError', code: 'ECONNREFUSED' }],
    ['times out in the owner check', {}, timeout, { error: 'TimeoutError' }],
    [
      'cannot reach the API for the owner check',
      {},
      unreachable,
      { error: 'TypeError', code: 'ECONNREFUSED' },
    ],
  ])('logs the write and only the cause when it %s', async (_name, outcome, meStatus, cause) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    answer(200, outcome, meStatus);
    await expect(writeForm(put)).resolves.toEqual(fail(FAILED));
    expect(log.mock.calls.map(([line]) => JSON.parse(line))).toEqual([
      { event: 'dashboard-write-failed', method: 'PUT', path: put.path, ...cause },
    ]);
  });

  it.each([
    [401, 200, 2],
    [200, 401, 1],
  ])('sends a write answered %i, owner check %i, to sign-in', async (status, meStatus, calls) => {
    const fetch = answer(status, apiError('Unauthorized'), meStatus);
    await expect(writeForm(put)).rejects.toThrow('redirect:/sign-in?next=%2Fdashboard%2Fthings');
    expect(fetch).toHaveBeenCalledTimes(calls);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('readOwned', () => {
  it('reads with GET and parses the answer', async () => {
    const fetch = answer(200, [{ id: 't1' }]);
    await expect(readOwned('/api/v1/me/things', things)).resolves.toEqual([{ id: 't1' }]);
    expect(fetch.mock.calls[0]?.[1]?.method).toBe('GET');
  });

  it.each([
    [200, [{ id: 1 }], 'Invalid type'],
    [404, apiError('Not found'), 'The read of /api/v1/me/things answered 404'],
  ])('refuses a %i answer outside the contract', async (status, body, message) => {
    answer(status, body);
    await expect(readOwned('/api/v1/me/things', things)).rejects.toThrow(message);
  });
});

describe('form fields', () => {
  it('reads text fields and turns missing or file values into empty text', () => {
    const form = new FormData();
    const file = new File(['x'], 'x.txt');
    form.append('file', file);
    for (const value of ['one', file, 'two']) form.append('a', value);
    expect([field(form, 'a'), field(form, 'none'), field(form, 'file')]).toEqual(['one', '', '']);
    expect(fieldList(form, 'a')).toEqual(['one', '', 'two']);
  });

  it('accepts only a uuid as an item id', () => {
    expect([isItemId(me.tenant.id), isItemId('../profile')]).toEqual([true, false]);
  });
});
