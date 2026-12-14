import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { cuttingProxy } from '../../packages/db/test/cutting-proxy.ts';

const setupDb = join(import.meta.dirname, '..', 'e2e', 'setup-db.ts');

it('fails the first database step within seconds, naming it, when Postgres never answers', async () => {
  const proxy = await cuttingProxy('postgres://owner:unused@127.0.0.1:5432/postgres');
  proxy.blackhole();
  const env = {
    TEST_DATABASE_URL: proxy.url,
    FF_APP_PASSWORD: 'unused',
    FF_AUTH_PASSWORD: 'unused',
  };
  const run = promisify(execFile)(process.execPath, [setupDb, 'fancyfolio_e2e_stalled'], {
    env,
    timeout: 20_000,
  });
  await expect(run).rejects.toMatchObject({
    code: 1,
    stderr: expect.stringContaining('drop database fancyfolio_e2e_stalled failed'),
  });
  await proxy.close();
});
