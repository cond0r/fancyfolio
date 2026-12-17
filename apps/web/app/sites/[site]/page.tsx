import { type SiteBundle, siteKey } from '@fancyfolio/contracts';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import * as v from 'valibot';
import { CaseStudyCards } from '../../../components/portfolio/case-study-cards.tsx';
import { ProfileHeader } from '../../../components/portfolio/profile-header.tsx';
import { ProjectList } from '../../../components/portfolio/projects.tsx';
import { Timeline } from '../../../components/portfolio/timeline.tsx';
import { getSite } from '../../../lib/api';
import { JsonLd } from '../../../lib/json-ld.tsx';
import { MarkdownBody } from '../../../lib/markdown.tsx';
import { pageMetadata, personJsonLd, siteName } from '../../../lib/site-meta.ts';

type Props = { params: Promise<{ site: string }> };

export const ensureStatic = 'navigation';
export const instant = false;

export function generateStaticParams() {
  return [{ site: '_' }];
}

async function siteOf({ params }: Props): Promise<SiteBundle | null> {
  const { site: key } = await params;
  return v.is(siteKey, key) ? getSite(key) : null;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const site = await siteOf(props);
  if (site === null) return {};
  const name = siteName(site);
  return pageMetadata(site, '/', name, site.profile.headline || `Portfolio of ${name}`);
}

export default async function SiteHome(props: Props) {
  const site = await siteOf(props);
  if (site === null) notFound();
  return (
    <main className="py-24">
      <div className="mx-auto max-w-3xl px-6">
        <ProfileHeader site={site} />
        {site.profile.bioMd && (
          <div className="mt-8">
            <MarkdownBody source={site.profile.bioMd} />
          </div>
        )}
      </div>
      <Timeline experiences={site.experiences} />
      <ProjectList projects={site.projects} />
      <CaseStudyCards caseStudies={site.caseStudies} />
      <JsonLd data={personJsonLd(site)} />
    </main>
  );
}
