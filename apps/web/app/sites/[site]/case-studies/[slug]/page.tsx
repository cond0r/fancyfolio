import { siteKey } from '@fancyfolio/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import * as v from 'valibot';
import { CaseStudyArticle } from '../../../../../components/case-study-article.tsx';
import { getCaseStudy, getSite } from '../../../../../lib/api.ts';
import { pageMetadata, siteName } from '../../../../../lib/site-meta.ts';

type Props = { params: Promise<{ site: string; slug: string }> };

export const ensureStatic = 'navigation';
export const instant = false;

export function generateStaticParams() {
  return [{ site: '_', slug: '_' }];
}

async function load({ params }: Props) {
  const { site: key, slug } = await params;
  const site = v.is(siteKey, key) ? await getSite(key) : null;
  if (site === null) return null;
  const study = await getCaseStudy(key, site.tenantId, slug);
  return study === null ? null : { site, study };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const found = await load(props);
  if (found === null) return {};
  const { site, study } = found;
  const name = siteName(site);
  return pageMetadata(
    site,
    `/case-studies/${encodeURIComponent(study.slug)}`,
    `${study.title} – ${name}`,
    study.summary || `A case study by ${name}`,
  );
}

export default async function CaseStudyPage(props: Props) {
  const found = await load(props);
  if (found === null) notFound();
  const { site, study } = found;
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <Link href="/" className="text-sm text-neutral-500 hover:underline">
        {`← ${siteName(site)}`}
      </Link>
      <CaseStudyArticle study={study} tenantId={site.tenantId} />
    </main>
  );
}
