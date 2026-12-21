'use server';

import { errorBody, tenantResponse } from '@fancyfolio/contracts';
import type { Route } from 'next';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import * as v from 'valibot';
import { callApi } from '@/lib/session.ts';

export type ClaimState = { error: string | null; subdomain: string };

const INVALID =
  'Use 3 to 32 lower-case letters, digits and inner hyphens. Some names are reserved.';
const FAILED = 'Could not create your site. Try again.';

async function conflictText(response: Response): Promise<string> {
  const body = v.safeParse(errorBody, await response.json().catch(() => null));
  return body.success ? body.output.error : FAILED;
}

export async function claimSubdomain(_previous: ClaimState, form: FormData): Promise<ClaimState> {
  const value = form.get('subdomain');
  const subdomain = typeof value === 'string' ? value : '';
  let response: Response;
  try {
    response = await callApi('/api/v1/tenants', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ subdomain }),
    });
  } catch {
    return { error: FAILED, subdomain };
  }
  if (response.status === 401) redirect('/sign-in?next=%2Fonboarding' as Route);
  if (response.status === 400) return { error: INVALID, subdomain };
  if (response.status === 409) return { error: await conflictText(response), subdomain };
  if (response.status !== 201) return { error: FAILED, subdomain };
  const claimed = v.safeParse(tenantResponse, await response.json().catch(() => null));
  if (!claimed.success) return { error: FAILED, subdomain };
  refresh();
  redirect('/dashboard');
}
