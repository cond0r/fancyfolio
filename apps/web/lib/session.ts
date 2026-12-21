import { type MeResponse, meResponse, parseEnv, type TenantResponse } from '@fancyfolio/contracts';
import type { Route } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import * as v from 'valibot';
import { sessionEnv } from '@/env.ts';
import { type ApiInit, apiFetch } from '@/lib/api.ts';

type ReturnTo = '/onboarding' | `/dashboard${string}`;
type Owner = { email: string; tenant: TenantResponse };

export async function callApi(path: `/api/v1/${string}`, init: ApiInit = {}): Promise<Response> {
  const { BETTER_AUTH_URL } = parseEnv(sessionEnv, process.env);
  const cookie = (await headers()).get('cookie');
  const sent = new Headers(init.headers);
  sent.delete('cookie');
  if (cookie !== null) sent.set('cookie', cookie);
  sent.set('origin', BETTER_AUTH_URL);
  return apiFetch(path, { ...init, headers: sent });
}

export async function getMe(): Promise<MeResponse | null> {
  const response = await callApi('/api/v1/me');
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`The session read answered ${response.status}`);
  return v.parse(meResponse, await response.json());
}

export async function requireMe(returnTo: ReturnTo): Promise<MeResponse> {
  const me = await getMe();
  if (me === null) redirect(`/sign-in?next=${encodeURIComponent(returnTo)}` as Route);
  return me;
}

export async function requireOwner(returnTo: ReturnTo): Promise<Owner> {
  const { email, tenant } = await requireMe(returnTo);
  if (tenant === null) redirect('/onboarding' as Route);
  return { email, tenant };
}
