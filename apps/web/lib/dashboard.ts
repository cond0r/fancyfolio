import { errorBody, itemParams } from '@fancyfolio/contracts';
import type { Route } from 'next';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import * as v from 'valibot';
import { callApi, requireOwner } from '@/lib/session.ts';

export const FAILED = 'Could not save. Try again.';
export const INVALID = 'Some values were refused. Check the marked fields.';
export const NOT_FOUND = 'This item no longer exists. Reload the page.';

export type FieldErrors = Partial<Record<string, string>>;
export type WriteResult = { error: string | null; fieldErrors: FieldErrors };
export type FormState<Values> = WriteResult & { values: Values };
export type NewFormState<Values> = FormState<Values> & { idempotencyKey: string };

type OwnPath = `/api/v1/me${string}`;
type Write = {
  page: `/dashboard${string}`;
  method: 'POST' | 'PUT' | 'DELETE';
  path: OwnPath;
  body: unknown;
  request: v.GenericSchema;
  response: v.GenericSchema;
  idempotencyKey?: string;
};

export function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

export function fieldList(form: FormData, name: string): string[] {
  return form.getAll(name).map((value) => (typeof value === 'string' ? value : ''));
}

export function createKey<Values>(
  previous: NewFormState<Values>,
  form: FormData,
  typed: Values,
): string {
  const editedRetry =
    previous.error !== null && JSON.stringify(previous.values) !== JSON.stringify(typed);
  return editedRetry ? crypto.randomUUID() : field(form, 'idempotencyKey');
}

export function isItemId(id: string): boolean {
  return v.is(itemParams, { id });
}

function staysOwned(path: OwnPath): boolean {
  return path.startsWith('/api/v1/me/') && new URL(path, 'http://localhost').pathname === path;
}

export async function readOwned<S extends v.GenericSchema>(
  path: OwnPath,
  schema: S,
): Promise<v.InferOutput<S>> {
  const response = await callApi(path);
  if (response.status !== 200) throw new Error(`The read of ${path} answered ${response.status}`);
  return v.parse(schema, await response.json());
}

function failed(error: string, fieldErrors: FieldErrors = {}): WriteResult {
  return { error, fieldErrors };
}

function refusedFields(request: v.GenericSchema, body: unknown): FieldErrors {
  const parsed = v.safeParse(request, body);
  if (parsed.success) return {};
  const fieldErrors: FieldErrors = {};
  for (const [path, messages] of Object.entries(v.flatten(parsed.issues).nested ?? {})) {
    const key = path.split('.')[0] ?? path;
    fieldErrors[key] ??= messages?.[0];
  }
  return fieldErrors;
}

function isUnanswered(thrown: unknown): boolean {
  if (!(thrown instanceof Error)) return false;
  return thrown.name === 'TimeoutError' || (thrown instanceof TypeError && Boolean(thrown.cause));
}

function logFailure({ method, path }: Write, thrown: unknown): void {
  const { name: error, cause } = thrown instanceof Error ? thrown : new Error();
  const code = cause instanceof Error && 'code' in cause ? cause.code : undefined;
  console.error(JSON.stringify({ event: 'dashboard-write-failed', method, path, error, code }));
}

async function readJson(response: Response, write: Write): Promise<unknown> {
  try {
    return await response.json();
  } catch (error) {
    logFailure(write, error);
    return null;
  }
}

async function answered(response: Response, write: Write): Promise<WriteResult> {
  if (response.status === 400) return failed(INVALID, refusedFields(write.request, write.body));
  if (response.status === 404) return failed(NOT_FOUND);
  if (response.status === 409) {
    const body = v.safeParse(errorBody, await readJson(response, write));
    return failed(body.success ? body.output.error : FAILED);
  }
  if (response.status !== (write.method === 'POST' ? 201 : 200)) return failed(FAILED);
  const body = v.safeParse(write.response, await readJson(response, write));
  if (!body.success) return failed(FAILED);
  refresh();
  return { error: null, fieldErrors: {} };
}

export async function writeForm(write: Write): Promise<WriteResult> {
  if (!staysOwned(write.path)) {
    logFailure(write, new Error('The path leaves the owned API'));
    return failed(FAILED);
  }
  try {
    await requireOwner(write.page);
  } catch (error) {
    if (!isUnanswered(error)) throw error;
    logFailure(write, error);
    return failed(FAILED);
  }
  let response: Response;
  try {
    response = await callApi(write.path, {
      method: write.method,
      headers: {
        'content-type': 'application/json',
        ...(write.idempotencyKey ? { 'idempotency-key': write.idempotencyKey } : {}),
      },
      body: JSON.stringify(write.body),
    });
  } catch (error) {
    logFailure(write, error);
    return failed(FAILED);
  }
  if (response.status === 401) redirect(`/sign-in?next=${encodeURIComponent(write.page)}` as Route);
  return answered(response, write);
}
