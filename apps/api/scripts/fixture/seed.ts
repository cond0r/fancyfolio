import { randomBytes } from 'node:crypto';
import { caseStudies, domains, experiences, profiles, projects } from '@fancyfolio/db';
import { and, desc, eq, sql } from 'drizzle-orm';
import { createAuth } from '../../src/auth.ts';
import { db } from '../../src/db.ts';
import { claimSite } from '../../src/routes/tenants.ts';
import { storedBody } from './body.ts';
import type { SiteFixture } from './types.ts';

async function account({ email, name, password }: SiteFixture): Promise<string> {
  const auth = createAuth([email]);
  const context = await auth.$context;
  const found = await context.internalAdapter.findUserByEmail(email, { includeAccounts: true });
  if (found === null) {
    const { user } = await auth.api.signUpEmail({ body: { email, name, password } });
    return user.id;
  }
  const hash = found.accounts.find(({ providerId }) => providerId === 'credential')?.password;
  if (!hash || !(await context.password.verify({ hash, password }))) {
    throw new Error(`Refused: ${email} exists with another password`);
  }
  return found.user.id;
}

async function claimOnce(userId: string, subdomain: string): Promise<void> {
  const owned = await db.withTenant({ kind: 'user', userId }, async (_, tenantId) => tenantId);
  if (owned !== null) return;
  const claimed = await claimSite(userId, subdomain);
  if ('conflict' in claimed) throw new Error(`could not claim ${subdomain}: ${claimed.conflict}`);
}

export async function seedSite(site: SiteFixture): Promise<void> {
  const userId = await account(site);
  await claimOnce(userId, site.subdomain);
  const bodies = site.caseStudies.map(({ bodyMarkdown }) => storedBody(bodyMarkdown));
  await db.withTenant({ kind: 'user', userId }, async (tx, tenantId) => {
    if (tenantId === null) throw new Error(`no tenant for ${site.email}`);
    await tx
      .update(profiles)
      .set(site.profile)
      .where(and(eq(profiles.tenantId, tenantId), eq(profiles.displayName, '')));
    if (site.domain !== undefined && (await tx.$count(domains)) === 0) {
      await tx.insert(domains).values({
        tenantId,
        hostname: site.domain,
        challengeToken: randomBytes(32).toString('base64url'),
        verifiedAt: sql`now()`,
        checkedAt: sql`now()`,
      });
    }
    if ((await tx.$count(experiences)) === 0) {
      await tx.insert(experiences).values(site.experiences.map((row) => ({ ...row, tenantId })));
    }
    if ((await tx.$count(projects)) === 0) {
      await tx.insert(projects).values(site.projects.map((row) => ({ ...row, tenantId })));
    }
    if ((await tx.$count(caseStudies)) > 0) return;
    const [latest] = await tx
      .select({ id: experiences.id })
      .from(experiences)
      .orderBy(desc(experiences.startsOn))
      .limit(1);
    await tx.insert(caseStudies).values(
      site.caseStudies.map(({ slug, title, summary, published }, index) => ({
        tenantId,
        slug,
        title,
        summary,
        body: bodies[index],
        experienceId: latest?.id ?? null,
        publishedAt: published ? new Date().toISOString() : null,
      })),
    );
  });
}
