import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const workflow = readFileSync(
  join(import.meta.dirname, '..', '..', '.github', 'workflows', 'ci.yml'),
  'utf8',
);
const dir = join(import.meta.dirname, '..', '..', '.github', 'workflows');
const workflows = readdirSync(dir).map((name) => readFileSync(join(dir, name), 'utf8'));
const allWorkflows = workflows.join('\n');
const lockfile = readFileSync(join(import.meta.dirname, '..', '..', 'pnpm-lock.yaml'), 'utf8');
function job(name: string): string {
  const start = workflow.indexOf(`\n  ${name}:\n`);
  if (start < 0) return '';
  const next = workflow.slice(start + 1).search(/\n {2}[\w-]+:\n/);
  return next < 0 ? workflow.slice(start) : workflow.slice(start, start + 1 + next);
}
const unitJob = job('unit');
const dbJob = job('db');
const e2eJob = job('e2e-shard');
const bunJob = job('bun');
const steps = workflows.flatMap((text) =>
  text.split(/\n {6}- /).map((step) => step.split(/\n(?= {0,4}\S)/)[0]),
);

describe('the CI workflows', () => {
  it('runs on pull requests and pushes to main with a read-only token', () => {
    expect(workflow).toMatch(/^on:\n {2}pull_request:\n {2}push:\n {4}branches: \[main\]\n\n/m);
    for (const text of workflows) expect(text).toMatch(/^permissions:\n {2}contents: read\n\n/m);
    for (const text of workflows) expect(text.match(/^\s*permissions:/gm)).toHaveLength(1);
  });

  it('never runs on pull_request_target or workflow_run', () => {
    expect(allWorkflows).not.toMatch(/pull_request_target|workflow_run/);
  });

  it('keeps the token out of every checkout', () => {
    const checkouts = steps.filter((step) => step.includes('uses: actions/checkout@'));
    expect(checkouts.length).toBeGreaterThan(0);
    for (const step of checkouts) expect(step).toMatch(/^ +persist-credentials: false$/m);
  });

  it('passes no expression into a run step', () => {
    const runSteps = steps.filter((step) => /(^|\n)\s*run:/.test(step));
    expect(runSteps.length).toBeGreaterThan(0);
    for (const step of runSteps) expect(step).not.toMatch(/\$\{\{/);
  });

  it('pins every action to a full commit SHA', () => {
    const refs = [...allWorkflows.matchAll(/^\s*(?:-\s+)?uses:\s*(\S+)/gm)].map((m) => m[1]);
    expect(refs.length).toBeGreaterThanOrEqual(10);
    for (const ref of refs) expect(ref).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
  });

  it('runs install, Biome, types, unit tests and the audit in the unit job', () => {
    for (const step of [
      'pnpm install --frozen-lockfile',
      'pnpm exec biome ci',
      'pnpm typecheck',
      'pnpm test:unit',
      'pnpm audit --audit-level high',
    ]) {
      expect(unitJob).toContain(`- run: ${step}\n`);
    }
    expect(dbJob).toContain('- run: pnpm test:db\n');
  });

  it('fails the required check and e2e jobs when any job they wait for did not succeed', () => {
    expect(job('check')).toContain('    needs: [changes, unit, db]\n    if: always()\n');
    expect(job('check')).toContain(
      '- run: test "$CHANGES" = success && test "$UNIT" = success && { test "$DB" = success || test "$DB" = skipped; }\n',
    );
    expect(job('e2e')).toContain('    needs: [changes, e2e-shard]\n    if: always()\n');
    expect(job('e2e')).toContain(
      '- run: test "$CHANGES" = success && { test "$RESULT" = success || test "$RESULT" = skipped; }\n',
    );
    expect(e2eJob).toContain('        shard: [1, 2, 3]\n');
    expect(e2eJob).toContain('- run: pnpm e2e --shard="$SHARD/3"\n');
  });

  it('decides what a pull request affects from both sides of a rename and fails when the diff fails', () => {
    expect(job('changes')).toContain(
      '            files=$(git diff --name-only --no-renames HEAD^1 HEAD)\n',
    );
    expect(job('changes')).toContain('done <<< "$files"');
    expect(job('changes')).toContain('apps/web/* | tests/e2e/*) e2e=true ;;');
    expect(job('changes')).toContain('*) db=true; e2e=true ;;');
    expect(job('changes')).toContain(
      '          db=true\n          e2e=true\n          if [ "$EVENT" = pull_request ]; then\n',
    );
    expect(dbJob).toContain("    if: needs.changes.outputs.db == 'true'\n");
    expect(e2eJob).toContain("    if: needs.changes.outputs.e2e == 'true'\n");
  });

  it('creates the owner and the Supabase roles the database suites check against', () => {
    for (const role of [
      "create role fancyfolio_owner login nosuperuser createdb createrole bypassrls password 'ci-owner-password-not-secret'",
      'create role anon nologin noinherit',
      'create role authenticated nologin noinherit',
      'create role service_role nologin noinherit bypassrls',
    ]) {
      expect(dbJob).toContain(`-c "${role}"`);
    }
  });

  it('runs e2e in the Playwright image of the locked version, pinned by digest', () => {
    const locked = lockfile.match(/^ {2}'@playwright\/test@([\d.]+)':$/m)?.[1];
    expect(locked).toBeDefined();
    expect(e2eJob).toMatch(
      new RegExp(
        `\\n {4}container:\\n {6}image: mcr\\.microsoft\\.com/playwright:v${locked?.replaceAll('.', '\\.')}-noble@sha256:[0-9a-f]{64}\\n {6}options: --user 1001\\n`,
      ),
    );
    expect(e2eJob).not.toContain('playwright install');
  });

  it('builds the web and runs the e2e specs with dummy env and no secrets', () => {
    expect(e2eJob).toContain('      NEXT_TELEMETRY_DISABLED: 1\n');
    for (const step of ['pnpm install --frozen-lockfile', 'pnpm build']) {
      expect(e2eJob).toContain(`- run: ${step}\n`);
    }
    expect(e2eJob.indexOf('- run: pnpm build\n')).toBeLessThan(e2eJob.indexOf('- run: pnpm e2e'));
    expect(workflow).not.toContain('secrets.');
  });

  it('runs the same tests under Bun without blocking the pull request', () => {
    expect(bunJob).toContain('    continue-on-error: true\n');
    expect(bunJob).toContain("- run: bun --bun run test --project '!db'\n");
    expect(workflow.match(/continue-on-error/g)).toHaveLength(1);
  });
});
