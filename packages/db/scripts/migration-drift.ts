export function migrationDrift(expected: string[], actual: string[]): string[] {
  return [
    ...expected.filter((id) => !actual.includes(id)).map((id) => `missing: ${id}`),
    ...actual.filter((id) => !expected.includes(id)).map((id) => `extra: ${id}`),
  ];
}
