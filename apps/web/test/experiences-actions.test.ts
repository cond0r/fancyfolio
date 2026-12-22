import { refresh } from 'next/cache';
import { describe, expect, it, vi } from 'vitest';
import {
  createExperience,
  deleteExperience,
  type ExperienceValues,
  updateExperience,
} from '@/app/(app)/dashboard/experiences/actions.ts';
import { FAILED, NOT_FOUND } from '@/lib/dashboard.ts';
import { answer, changed, forged, form, token, useActionEnv, write } from './action-fixtures.ts';

vi.mock('next/headers', () => ({ headers: vi.fn() }));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));

const id = '5d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const key = 'c0ffee00-0000-4000-8000-000000000001';
const items = 'http://127.0.0.1:3201/api/v1/me/experiences';
const typed: ExperienceValues = {
  company: 'Harbor Analytics',
  role: 'Data engineer',
  location: '',
  startsOn: '2021-04-01',
  endsOn: '',
  summaryMd: 'Built **ingest**.',
};
const ended: ExperienceValues = { ...typed, endsOn: '2024-06-30' };
const blank: ExperienceValues = {
  company: '',
  role: '',
  location: '',
  startsOn: '',
  endsOn: '',
  summaryMd: '',
};
const previous = { error: null, fieldErrors: {}, values: blank, idempotencyKey: key };
const saved = { ...typed, id, endsOn: null, updatedAt: '2026-10-13 10:05:00.5+00' };

useActionEnv();

describe('createExperience', () => {
  it('posts only the contract fields with an empty end as null and the form key, then refreshes', async () => {
    const fetch = answer(201, saved);
    const sent = form(typed, [
      ['idempotencyKey', key],
      ['id', id],
      ['updatedAt', token],
      ...forged,
    ]);
    await expect(createExperience(previous, sent)).resolves.toEqual({
      error: null,
      fieldErrors: {},
      values: blank,
      idempotencyKey: expect.not.stringMatching(key),
    });
    const request = write(fetch);
    expect(request.url).toBe(items);
    expect(request.method).toBe('POST');
    expect(request.body).toBe(
      '{"company":"Harbor Analytics","role":"Data engineer","location":"","startsOn":"2021-04-01","endsOn":null,"summaryMd":"Built **ingest**."}',
    );
    expect(request.headers.get('idempotency-key')).toBe(key);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('sends an anonymous call to sign-in without a write', async () => {
    const fetch = answer(201, saved, 401);
    await expect(
      createExperience(previous, form(typed, [['idempotencyKey', key]])),
    ).rejects.toThrow('redirect:/sign-in?next=%2Fdashboard%2Fexperiences');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('keeps the typed values and the form key when the write fails, then sends an edited retry under a new key', async () => {
    const fetch = answer(500, {});
    const kept = await createExperience(previous, form(typed, [['idempotencyKey', key]]));
    expect(kept).toEqual({ ...previous, error: FAILED, values: typed });
    await createExperience(kept, form(typed, [['idempotencyKey', key]]));
    const edited = await createExperience(kept, form(ended, [['idempotencyKey', key]]));
    expect(edited.idempotencyKey).not.toBe(key);
    const sent = [1, 3, 5].map((call) =>
      new Headers(fetch.mock.calls[call]?.[1].headers).get('idempotency-key'),
    );
    expect(sent).toEqual([key, key, edited.idempotencyKey]);
  });
});

describe('updateExperience', () => {
  it('puts the contract fields with the exact loaded version to the item, then refreshes', async () => {
    const fetch = answer(200, { ...saved, endsOn: ended.endsOn });
    const sent = form(ended, [['id', id], ['updatedAt', token], ...forged]);
    await expect(updateExperience(previous, sent)).resolves.toEqual({
      error: null,
      fieldErrors: {},
      values: ended,
    });
    const request = write(fetch);
    expect(request.url).toBe(`${items}/${id}`);
    expect(request.method).toBe('PUT');
    expect(request.body).toBe(
      '{"company":"Harbor Analytics","role":"Data engineer","location":"","startsOn":"2021-04-01","endsOn":"2024-06-30","summaryMd":"Built **ingest**.","updatedAt":"2026-10-13 10:00:00.123456+00"}',
    );
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a stale version', 409, changed, id, changed],
    ['another tenant item', 404, 'Not found', '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d', NOT_FOUND],
  ])('keeps the typed values on %s', async (_case, status, text, itemId, error) => {
    answer(status, { error: text, requestId: 'r1' });
    await expect(
      updateExperience(
        previous,
        form(typed, [
          ['id', itemId],
          ['updatedAt', token],
        ]),
      ),
    ).resolves.toEqual({ error, fieldErrors: {}, values: typed });
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('deleteExperience', () => {
  it('deletes the item with the exact loaded version, then refreshes', async () => {
    const fetch = answer(200, { id });
    await expect(
      deleteExperience(
        { error: null, fieldErrors: {} },
        form({}, [['id', id], ['updatedAt', token], ...forged]),
      ),
    ).resolves.toEqual({ error: null, fieldErrors: {} });
    const request = write(fetch);
    expect(request.url).toBe(`${items}/${id}`);
    expect(request.method).toBe('DELETE');
    expect(request.body).toBe('{"updatedAt":"2026-10-13 10:00:00.123456+00"}');
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe('a malformed id', () => {
  it('is not found on update and delete without an API call', async () => {
    const fetch = answer(200, saved);
    const bad: [string, string][] = [
      ['id', '../profile'],
      ['updatedAt', token],
    ];
    await expect(updateExperience(previous, form(typed, bad))).resolves.toEqual({
      error: NOT_FOUND,
      fieldErrors: {},
      values: typed,
    });
    await expect(
      deleteExperience({ error: null, fieldErrors: {} }, form({}, bad)),
    ).resolves.toEqual({
      error: NOT_FOUND,
      fieldErrors: {},
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
