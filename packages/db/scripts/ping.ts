import { parseEnv } from '@fancyfolio/contracts';
import * as v from 'valibot';
import { connect } from '../src/client.ts';

const { DATABASE_URL } = parseEnv(
  v.object({ DATABASE_URL: v.pipe(v.string(), v.url()) }),
  process.env,
);
const pool = connect(DATABASE_URL, { max: 1, connectionTimeoutMillis: 20_000 });
try {
  await pool.query('select 1');
  console.log('Database reachable.');
} catch {
  console.error(
    'Database unreachable. If the Supabase project is paused, restore it in the dashboard, then run this again.',
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}
