import { siteKey } from '@fancyfolio/contracts';
import { notFound } from 'next/navigation';
import * as v from 'valibot';
import { ProfileHeader } from '../../../components/portfolio/profile-header.tsx';
import { getSite } from '../../../lib/api';

export const ensureStatic = 'navigation';
export const instant = false;

export function generateStaticParams() {
  return [{ site: '_' }];
}

export default async function SiteHome({ params }: { params: Promise<{ site: string }> }) {
  const { site: key } = await params;
  const site = v.is(siteKey, key) ? await getSite(key) : null;
  if (site === null) notFound();
  return (
    <main className="mx-auto max-w-2xl px-6 py-24">
      <ProfileHeader site={site} />
    </main>
  );
}
