import * as v from 'valibot';
import { LIMITS } from './limits.ts';
import { caseStudyCard, projectCard } from './sites.ts';

export const searchQuery = v.object({
  q: v.pipe(
    v.string(),
    v.minLength(1),
    v.maxLength(LIMITS.searchQuery),
    v.regex(/^\P{Cc}*$/u),
    v.description(`Search words, 1 to ${LIMITS.searchQuery} characters without control characters`),
  ),
});

export const searchResults = v.pipe(
  v.strictObject({
    caseStudies: v.array(caseStudyCard),
    projects: v.array(projectCard),
  }),
  v.metadata({ ref: 'SearchResults' }),
);

export type SearchResults = v.InferOutput<typeof searchResults>;
