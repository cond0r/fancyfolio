import * as v from 'valibot';
import { boundedText, requiredText } from './common.ts';
import { storedDocument } from './document.ts';
import { LIMITS } from './limits.ts';
import { caseStudySlug } from './sites.ts';

function serverVersion(of: string) {
  return v.pipe(
    v.string(),
    v.uuid(),
    v.description(`The ${of} version read with the case study, sent back unchanged`),
  );
}

const metaVersion = serverVersion('metadata');
const bodyVersion = serverVersion('body');

const metadata = {
  slug: caseStudySlug,
  title: requiredText(LIMITS.title),
  summary: boundedText(LIMITS.summary),
  experienceId: v.nullable(v.pipe(v.string(), v.uuid())),
  published: v.boolean(),
};

export const createCaseStudyBody = v.pipe(
  v.strictObject({ ...metadata, body: v.optional(storedDocument) }),
  v.metadata({ ref: 'NewCaseStudy' }),
);

export const updateCaseStudyBody = v.pipe(
  v.strictObject({ ...metadata, metaVersion }),
  v.metadata({ ref: 'UpdateCaseStudy' }),
);

export const saveCaseStudyBody = v.pipe(
  v.strictObject({ body: storedDocument, bodyVersion }),
  v.metadata({ ref: 'SaveCaseStudyBody' }),
);

export const deleteCaseStudyBody = v.pipe(
  v.strictObject({ metaVersion }),
  v.metadata({ ref: 'DeleteCaseStudy' }),
);

export const saveHeaders = v.object({
  'idempotency-key': v.pipe(
    v.string(),
    v.uuid(),
    v.description('A new uuid per save; sending it again answers the save it made'),
  ),
});

const nullableText = v.nullable(v.string());

export const ownerCaseStudyCard = v.pipe(
  v.strictObject({
    id: v.string(),
    slug: v.string(),
    title: v.string(),
    summary: v.string(),
    coverUrl: nullableText,
    experienceId: nullableText,
    publishedAt: nullableText,
    updatedAt: v.string(),
    metaVersion: v.string(),
    bodyVersion: v.string(),
  }),
  v.metadata({ ref: 'OwnerCaseStudyCard' }),
);

export const ownerCaseStudy = v.pipe(
  v.strictObject({
    ...ownerCaseStudyCard.entries,
    body: v.looseObject({ blocks: v.array(v.unknown()) }),
  }),
  v.metadata({ ref: 'OwnerCaseStudy' }),
);

export const ownerCaseStudyList = v.array(ownerCaseStudyCard);

export const savedBody = v.pipe(
  v.strictObject({ bodyVersion: v.string() }),
  v.metadata({ ref: 'SavedCaseStudyBody' }),
);

export type NewCaseStudy = v.InferOutput<typeof createCaseStudyBody>;
export type UpdateCaseStudy = v.InferOutput<typeof updateCaseStudyBody>;
export type SaveCaseStudyBody = v.InferOutput<typeof saveCaseStudyBody>;
export type OwnerCaseStudyCard = v.InferOutput<typeof ownerCaseStudyCard>;
export type OwnerCaseStudy = v.InferOutput<typeof ownerCaseStudy>;
