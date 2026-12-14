import { LIMITS, searchQuery, searchResults, siteParams } from '@fancyfolio/contracts';
import { caseStudies, projects } from '@fancyfolio/db';
import { asc, desc, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { db } from '../db.ts';
import { type Env, notFound, pathParams, queryParams, responds } from '../shell.ts';
import { card, projectCard } from './sites.ts';

const bodyText = sql`jsonb_path_query_array(${caseStudies.body}, 'lax $.blocks[*].fields.*')
  || jsonb_path_query_array(${caseStudies.body}, 'lax $.blocks[*].slots.*[*].fields.*')`;

function matches(text: ReturnType<typeof sql>, q: string) {
  return sql`${text} @@ websearch_to_tsquery('simple', ${q})`;
}

export const search = new Hono<Env>().get(
  '/:key/search',
  responds(searchResults, 400, 404),
  pathParams(siteParams),
  queryParams(searchQuery),
  async (c) => {
    const { q } = c.req.valid('query');
    const found = await db.withTenant(
      { kind: 'site', site: c.req.valid('param').key },
      async (tx, tenantId) =>
        tenantId === null
          ? null
          : Promise.all([
              tx
                .select(card)
                .from(caseStudies)
                .where(
                  matches(
                    sql`to_tsvector('simple', concat_ws(' ', ${caseStudies.title}, ${caseStudies.summary}))
                    || jsonb_to_tsvector('simple', ${bodyText}, '["string"]')`,
                    q,
                  ),
                )
                .orderBy(desc(caseStudies.publishedAt), asc(caseStudies.slug))
                .limit(LIMITS.searchResults),
              tx
                .select(projectCard)
                .from(projects)
                .where(
                  matches(
                    sql`to_tsvector('simple', concat_ws(' ', ${projects.name}, ${projects.description}, array_to_string(${projects.tags}, ' ')))`,
                    q,
                  ),
                )
                .orderBy(desc(projects.createdAt), asc(projects.id))
                .limit(LIMITS.searchResults),
            ]),
    );
    if (found === null) return notFound(c);
    const [studies, items] = found;
    return c.json({
      caseStudies: studies,
      projects: items.slice(0, LIMITS.searchResults - studies.length),
    });
  },
);
