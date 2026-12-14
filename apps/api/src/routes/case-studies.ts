import {
  createCaseStudyBody,
  createHeaders,
  deleteCaseStudyBody,
  deletedResponse,
  itemParams,
  LIMITS,
  ownerCaseStudy,
  ownerCaseStudyCard,
  ownerCaseStudyList,
  saveCaseStudyBody,
  savedBody,
  saveHeaders,
  updateCaseStudyBody,
} from '@fancyfolio/contracts';
import { caseStudies } from '@fancyfolio/db';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { Context } from 'hono';
import { Hono } from 'hono';
import { storedBody } from '../lib/case-study-body.ts';
import {
  asOwner,
  busyOnLockTimeout,
  insertCapped,
  ownedItem,
  updateMatching,
} from '../lib/versioned-write.ts';
import { requireSession, type SessionEnv } from '../middleware/session.ts';
import {
  creates,
  errorCode,
  errorField,
  jsonBody,
  pathParams,
  refuse,
  requestHeaders,
  responds,
} from '../shell.ts';

const card = {
  id: caseStudies.id,
  slug: caseStudies.slug,
  title: caseStudies.title,
  summary: caseStudies.summary,
  coverUrl: caseStudies.coverUrl,
  experienceId: caseStudies.experienceId,
  publishedAt: caseStudies.publishedAt,
  updatedAt: caseStudies.updatedAt,
  metaVersion: caseStudies.metaVersion,
  bodyVersion: caseStudies.bodyVersion,
};
const full = { ...card, body: caseStudies.body };
const stale = 'Changed elsewhere; reload and try again';

function publishedAt(published: boolean) {
  return published ? sql`coalesce(${caseStudies.publishedAt}, now())` : null;
}

function refused(error: unknown): 'slug' | 'experience' {
  const code = errorCode(error);
  const constraint = errorField(error, 'constraint');
  if (code === '23505' && constraint === 'case_studies_tenant_id_slug_unique') return 'slug';
  if (code === '23503' && constraint === 'case_studies_experience_fk') return 'experience';
  throw error;
}

function refuseWrite(c: Context<SessionEnv>, reason: 'slug' | 'experience') {
  return reason === 'slug'
    ? refuse(c, 409, 'This slug is already used')
    : refuse(c, 400, 'Unknown experience');
}

export const caseStudiesRoute = new Hono<SessionEnv>()
  .get('/', responds(ownerCaseStudyList, 401, 404), requireSession, async (c) => {
    const list = await asOwner(c, (tx, tenantId) =>
      tx
        .select(card)
        .from(caseStudies)
        .where(eq(caseStudies.tenantId, tenantId))
        .orderBy(
          sql`${caseStudies.publishedAt} is not null`,
          desc(caseStudies.publishedAt),
          asc(caseStudies.slug),
        ),
    );
    return list === null ? refuse(c, 404) : c.json(list);
  })
  .post(
    '/',
    creates(ownerCaseStudy, 400, 401, 404, 409, 413, 503),
    requireSession,
    requestHeaders(createHeaders),
    jsonBody(createCaseStudyBody),
    async (c) => {
      const id = c.req.valid('header')['idempotency-key'];
      const { published, body, ...values } = c.req.valid('json');
      const stored = body === undefined ? undefined : storedBody(body);
      if (body !== undefined && stored === undefined) return refuse(c, 400);
      const created = await asOwner(c, (tx, tenantId) =>
        insertCapped(
          tx,
          caseStudies,
          LIMITS.caseStudies,
          { id, tenantId },
          (where) => tx.select(full).from(caseStudies).where(where),
          () =>
            tx
              .insert(caseStudies)
              .values({
                ...values,
                ...(stored && { body: stored }),
                id,
                tenantId,
                publishedAt: published ? sql`now()` : null,
              })
              .onConflictDoNothing({ target: caseStudies.id })
              .returning(full),
        ),
      )
        .catch(busyOnLockTimeout)
        .catch(refused);
      if (created === 'slug' || created === 'experience') return refuseWrite(c, created);
      if (created === null) return refuse(c, 404);
      if (created === 'busy') return refuse(c, 503);
      if (created === 'full') {
        return refuse(c, 409, `You can keep at most ${LIMITS.caseStudies} case studies`);
      }
      if (created === 'taken') return refuse(c, 409);
      return c.json(created, 201);
    },
  )
  .get(
    '/:id',
    responds(ownerCaseStudy, 401, 404),
    requireSession,
    pathParams(itemParams),
    async (c) => {
      const row = await asOwner(c, async (tx, tenantId) => {
        const [found] = await tx
          .select(full)
          .from(caseStudies)
          .where(ownedItem(caseStudies, tenantId, c.req.valid('param').id));
        return found;
      });
      return row == null ? refuse(c, 404) : c.json(row);
    },
  )
  .put(
    '/:id',
    responds(ownerCaseStudyCard, 400, 401, 404, 409, 413),
    requireSession,
    pathParams(itemParams),
    jsonBody(updateCaseStudyBody),
    async (c) => {
      const { metaVersion, published, ...values } = c.req.valid('json');
      const saved = await asOwner(c, (tx, tenantId) =>
        updateMatching(
          tx,
          caseStudies,
          ownedItem(caseStudies, tenantId, c.req.valid('param').id),
          eq(caseStudies.metaVersion, metaVersion),
          (where) =>
            tx
              .update(caseStudies)
              .set({ ...values, publishedAt: publishedAt(published) })
              .where(where)
              .returning(card),
        ),
      ).catch(refused);
      if (saved === 'slug' || saved === 'experience') return refuseWrite(c, saved);
      if (saved === null || saved === 404) return refuse(c, 404);
      if (saved === 409) return refuse(c, 409, stale);
      return c.json(saved);
    },
  )
  .put(
    '/:id/body',
    responds(savedBody, 400, 401, 404, 409, 413),
    requireSession,
    pathParams(itemParams),
    requestHeaders(saveHeaders),
    jsonBody(saveCaseStudyBody),
    async (c) => {
      const saveKey = c.req.valid('header')['idempotency-key'];
      const { body, bodyVersion } = c.req.valid('json');
      const stored = storedBody(body);
      if (stored === undefined) return refuse(c, 400);
      const saved = await asOwner(c, async (tx, tenantId) => {
        const owned = ownedItem(caseStudies, tenantId, c.req.valid('param').id);
        const [row] = await tx
          .update(caseStudies)
          .set({ body: stored, saveKey })
          .where(and(owned, eq(caseStudies.bodyVersion, bodyVersion)))
          .returning({ bodyVersion: caseStudies.bodyVersion });
        if (row !== undefined) return row;
        const [current] = await tx
          .select({ bodyVersion: caseStudies.bodyVersion, saveKey: caseStudies.saveKey })
          .from(caseStudies)
          .where(owned);
        if (current === undefined) return 404;
        return current.saveKey === saveKey ? { bodyVersion: current.bodyVersion } : 409;
      });
      if (saved === null || saved === 404) return refuse(c, 404);
      if (saved === 409) return refuse(c, 409, stale);
      return c.json(saved);
    },
  )
  .delete(
    '/:id',
    responds(deletedResponse, 400, 401, 404, 409, 413),
    requireSession,
    pathParams(itemParams),
    jsonBody(deleteCaseStudyBody),
    async (c) => {
      const { id } = c.req.valid('param');
      const deleted = await asOwner(c, (tx, tenantId) =>
        updateMatching(
          tx,
          caseStudies,
          ownedItem(caseStudies, tenantId, id),
          eq(caseStudies.metaVersion, c.req.valid('json').metaVersion),
          (where) => tx.delete(caseStudies).where(where).returning({ id: caseStudies.id }),
        ),
      );
      if (deleted === null || deleted === 404) return refuse(c, 404);
      if (deleted === 409) return refuse(c, 409, stale);
      return c.json({ id });
    },
  );
