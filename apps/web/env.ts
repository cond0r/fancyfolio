import { hostEnv } from '@fancyfolio/contracts';
import * as v from 'valibot';

export const apiEnv = v.intersect([
  hostEnv,
  v.object({ API_URL: v.pipe(v.string(), v.url(), v.regex(/^https?:\/\//)) }),
]);

export const revalidateEnv = v.object({
  REVALIDATE_SECRET: v.pipe(v.string(), v.regex(/^[\x21-\x7e]{32,}$/)),
});

export const sessionEnv = v.object({
  BETTER_AUTH_URL: v.pipe(v.string(), v.url(), v.regex(/^https?:\/\//)),
});
