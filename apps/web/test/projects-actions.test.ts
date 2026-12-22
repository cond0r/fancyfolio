import { refresh } from 'next/cache';
import { describe, expect, it, vi } from 'vitest';
import {
  createProject,
  deleteProject,
  type ProjectValues,
  updateProject,
} from '@/app/(app)/dashboard/projects/actions.ts';
import { INVALID, NOT_FOUND } from '@/lib/dashboard.ts';
import { answer, changed, forged, form, token, useActionEnv, write } from './action-fixtures.ts';

vi.mock('next/headers', () => ({ headers: vi.fn() }));
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));

const id = '7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d';
const key = 'c0ffee00-0000-4000-8000-000000000002';
const items = 'http://127.0.0.1:3201/api/v1/me/projects';
const typed: ProjectValues = {
  name: 'ledger-check',
  description: 'Reconciles ledgers.',
  url: 'https://ledger-check.example.test',
  repoUrl: '',
  tags: ' postgres, ,typescript ,',
};
const blank: ProjectValues = { name: '', description: '', url: '', repoUrl: '', tags: '' };
const previous = { error: null, fieldErrors: {}, values: blank, idempotencyKey: key };
const saved = {
  id,
  name: typed.name,
  description: typed.description,
  url: typed.url,
  repoUrl: null,
  tags: ['postgres', 'typescript'],
  updatedAt: '2026-10-13 10:05:00.5+00',
};
const fields =
  '"name":"ledger-check","description":"Reconciles ledgers.","url":"https://ledger-check.example.test","repoUrl":null,"tags":["postgres","typescript"]';

useActionEnv();

describe('createProject', () => {
  it('posts only the contract fields with split tags, an empty link as null and the form key, then refreshes', async () => {
    const fetch = answer(201, saved);
    const sent = form(typed, [
      ['idempotencyKey', key],
      ['id', id],
      ['updatedAt', token],
      ...forged,
    ]);
    await expect(createProject(previous, sent)).resolves.toEqual({
      error: null,
      fieldErrors: {},
      values: blank,
      idempotencyKey: expect.not.stringMatching(key),
    });
    const request = write(fetch);
    expect(request.url).toBe(items);
    expect(request.method).toBe('POST');
    expect(request.body).toBe(`{${fields}}`);
    expect(request.headers.get('idempotency-key')).toBe(key);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('marks only the refused link when the API refuses an http url', async () => {
    answer(400, { error: 'Bad request', requestId: 'r1' });
    const insecure = { ...typed, url: 'http://insecure.example.test' };
    const kept = await createProject(previous, form(insecure, [['idempotencyKey', key]]));
    expect(kept.error).toBe(INVALID);
    expect(kept.fieldErrors.url).toBeDefined();
    expect(kept.fieldErrors.name).toBeUndefined();
    expect(kept.values).toEqual(insecure);
    expect(refresh).not.toHaveBeenCalled();
    const edited = await createProject(kept, form(typed, [['idempotencyKey', key]]));
    expect(edited.idempotencyKey).not.toBe(key);
  });
});

describe('updateProject', () => {
  it('puts the contract fields with the exact loaded version to the item, then refreshes', async () => {
    const fetch = answer(200, saved);
    const sent = form(typed, [['id', id], ['updatedAt', token], ...forged]);
    await expect(updateProject(previous, sent)).resolves.toEqual({
      error: null,
      fieldErrors: {},
      values: typed,
    });
    const request = write(fetch);
    expect(request.url).toBe(`${items}/${id}`);
    expect(request.method).toBe('PUT');
    expect(request.body).toBe(`{${fields},"updatedAt":"2026-10-13 10:00:00.123456+00"}`);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('keeps the typed values when the version is stale', async () => {
    answer(409, { error: changed, requestId: 'r1' });
    await expect(
      updateProject(
        previous,
        form(typed, [
          ['id', id],
          ['updatedAt', token],
        ]),
      ),
    ).resolves.toEqual({ error: changed, fieldErrors: {}, values: typed });
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('deleteProject', () => {
  it('deletes the item with the exact loaded version, then refreshes', async () => {
    const fetch = answer(200, { id });
    await expect(
      deleteProject(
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
    await expect(updateProject(previous, form(typed, bad))).resolves.toEqual({
      error: NOT_FOUND,
      fieldErrors: {},
      values: typed,
    });
    await expect(deleteProject({ error: null, fieldErrors: {} }, form({}, bad))).resolves.toEqual({
      error: NOT_FOUND,
      fieldErrors: {},
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
