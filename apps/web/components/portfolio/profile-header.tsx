import type { SiteBundle } from '@fancyfolio/contracts';
import { LinkView } from '@/components/blocks/link.tsx';
import { siteName } from '@/lib/site-meta.ts';

export function ProfileHeader({ site }: { site: SiteBundle }) {
  const { headline, location, links } = site.profile;
  return (
    <header>
      <h1 className="text-4xl font-semibold tracking-tight">{siteName(site)}</h1>
      <p className="mt-4 text-lg text-neutral-600">{headline}</p>
      <p className="mt-1 text-neutral-500">{location}</p>
      {links.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {links.map((link) => (
            <li key={link.url}>
              <LinkView href={link.url}>{link.label}</LinkView>
            </li>
          ))}
        </ul>
      )}
    </header>
  );
}
