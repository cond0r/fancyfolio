import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, inject, it } from 'vitest';

const { PATH, DATABASE_CA_CERT } = process.env;

function ping(url: string) {
  return spawnSync(process.execPath, [join(import.meta.dirname, '..', 'scripts', 'ping.ts')], {
    env: { PATH, DATABASE_CA_CERT, DATABASE_URL: url },
    encoding: 'utf8',
    timeout: 30_000,
  });
}

it('runs one query as the app role and exits 0', () => {
  const child = ping(inject('db').appUrl);
  expect(child.stdout.trim()).toBe('Database reachable.');
  expect(child.status).toBe(0);
});

it('names a paused project and exits 1 without printing the URL when nothing answers', () => {
  const child = ping('postgres://ff_app:not-a-real-secret@127.0.0.1:1/fancyfolio');
  expect(child.stderr).toContain('Supabase project is paused');
  expect(`${child.stdout}${child.stderr}`).not.toContain('not-a-real-secret');
  expect(child.status).toBe(1);
});
