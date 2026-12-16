import { hostEnv, isHttpsUrl, isLinkUrl, parseEnv, type SiteBundle } from '@fancyfolio/contracts';
import type { Metadata } from 'next';

export function siteName(site: SiteBundle): string {
  return site.profile.displayName || site.subdomain;
}

export function canonicalUrl(site: SiteBundle, path = '/'): string {
  const { ROOT_DOMAIN } = parseEnv(hostEnv, process.env);
  return `https://${site.domain ?? `${site.subdomain}.${ROOT_DOMAIN}`}${path}`;
}

export function pageMetadata(
  site: SiteBundle,
  path: string,
  title: string,
  description: string,
): Metadata {
  const url = canonicalUrl(site, path);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: 'website', url, title, description, siteName: siteName(site) },
    twitter: { card: 'summary', title, description },
  };
}

export function personJsonLd(site: SiteBundle) {
  const sameAs = site.profile.links
    .map((link) => link.url)
    .filter((url) => isHttpsUrl(url) && isLinkUrl(url));
  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: siteName(site),
    jobTitle: site.profile.headline || undefined,
    url: canonicalUrl(site),
    sameAs: sameAs.length > 0 ? sameAs : undefined,
  };
}
