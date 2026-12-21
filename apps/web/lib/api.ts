import {
  type CaseStudy,
  caseStudy,
  caseStudySlug,
  parseEnv,
  type SiteBundle,
  siteBundle,
  siteKey,
} from '@fancyfolio/contracts';
import { cacheLife, cacheTag } from 'next/cache';
import * as v from 'valibot';
import { apiEnv } from '@/env.ts';

export type ApiInit = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: BodyInit;
  headers?: HeadersInit;
};

export function apiFetch(path: string, init: ApiInit = {}): Promise<Response> {
  const { API_URL, ROOT_DOMAIN } = parseEnv(apiEnv, process.env);
  const headers = new Headers(init.headers);
  headers.set('x-forwarded-host', ROOT_DOMAIN);
  return fetch(new URL(path, API_URL), {
    method: init.method ?? 'GET',
    body: init.body,
    cache: 'no-store',
    redirect: 'error',
    headers: Object.fromEntries(headers),
    signal: AbortSignal.timeout(5_000),
  });
}

export async function getSite(key: string): Promise<SiteBundle | null> {
  'use cache';
  cacheLife('site');
  cacheTag(`site:${key}`);
  const res = await apiFetch(`/api/v1/sites/${encodeURIComponent(key)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Site read failed: ${res.status}`);
  const site = v.safeParse(siteBundle, await res.json());
  if (!site.success) throw new Error('Site read failed: malformed bundle');
  cacheTag(`tenant:${site.output.tenantId}`);
  return site.output;
}

export async function getCaseStudy(
  key: string,
  tenantId: string,
  slug: string,
): Promise<CaseStudy | null> {
  'use cache';
  if (!v.is(siteKey, key) || !v.is(caseStudySlug, slug)) return null;
  cacheLife('site');
  cacheTag(`site:${key}`, `tenant:${tenantId}`);
  const res = await apiFetch(
    `/api/v1/sites/${encodeURIComponent(key)}/case-studies/${encodeURIComponent(slug)}`,
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Case study read failed: ${res.status}`);
  const study = v.safeParse(caseStudy, await res.json());
  if (!study.success) throw new Error('Case study read failed: malformed case study');
  return study.output;
}
