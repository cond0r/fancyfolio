import { expect, it } from 'vitest';
import { migrationDrift } from '../scripts/migration-drift.ts';

it.each([
  ['nothing when every entry is applied as checked out', ['1 a', '2 b'], []],
  ['a migration edited after it was applied', ['1 a', '2 x'], ['missing: 2 b', 'extra: 2 x']],
  ['an entry the migrator skipped', ['1 a', '3 c'], ['missing: 2 b', 'extra: 3 c']],
])('reports %s', (_case, applied, drift) => {
  expect(migrationDrift(['1 a', '2 b'], applied)).toEqual(drift);
});
