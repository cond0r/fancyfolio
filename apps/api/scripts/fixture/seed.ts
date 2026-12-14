import { caseStudies, experiences, profiles, projects } from '@fancyfolio/db';
import { eq } from 'drizzle-orm';
import { createAuth } from '../../src/auth.ts';
import { db } from '../../src/db.ts';
import { claimSite } from '../../src/routes/tenants.ts';
import { storedBody } from './body.ts';
import type { SiteFixture } from './types.ts';

async function signUp({ email, name, password }: SiteFixture): Promise<string> {
  const { user } = await createAuth([email]).api.signUpEmail({ body: { email, name, password } });
  return user.id;
}

export async function seedSite(site: SiteFixture): Promise<void> {
  const userId = await signUp(site);
  const claimed = await claimSite(userId, site.subdomain);
  if ('conflict' in claimed)
    throw new Error(`could not claim ${site.subdomain}: ${claimed.conflict}`);
  const bodies = site.caseStudies.map(({ bodyMarkdown }) => storedBody(bodyMarkdown));
  await db.withTenant({ kind: 'user', userId }, async (tx, tenantId) => {
    if (tenantId === null) throw new Error(`no tenant for ${site.email}`);
    await tx.update(profiles).set(site.profile).where(eq(profiles.tenantId, tenantId));
    const [first] = await tx
      .insert(experiences)
      .values(site.experiences.map((row) => ({ ...row, tenantId })))
      .returning({ id: experiences.id });
    await tx.insert(projects).values(site.projects.map((row) => ({ ...row, tenantId })));
    await tx.insert(caseStudies).values(
      site.caseStudies.map(({ slug, title, summary, published }, index) => ({
        tenantId,
        slug,
        title,
        summary,
        body: bodies[index],
        experienceId: first?.id ?? null,
        publishedAt: published ? new Date().toISOString() : null,
      })),
    );
  });
}
