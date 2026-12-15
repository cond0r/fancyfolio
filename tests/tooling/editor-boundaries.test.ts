import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { transformWithOxc } from 'vite';
import { afterAll, describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..', '..');
const tempTrees: string[] = [];

afterAll(() => {
  for (const dir of tempTrees) rmSync(dir, { recursive: true, force: true });
});

function lintAt(path: string, source: string, neighbours: Record<string, string> = {}) {
  const tree = mkdtempSync(join(tmpdir(), 'ff-lint-'));
  tempTrees.push(tree);
  copyFileSync(join(root, 'biome.json'), join(tree, 'biome.json'));
  for (const [file, text] of Object.entries({ ...neighbours, [path]: source })) {
    mkdirSync(dirname(join(tree, file)), { recursive: true });
    writeFileSync(join(tree, file), text);
  }
  const result = spawnSync(
    join(root, 'node_modules', '.bin', 'biome'),
    ['lint', '--colors=off', '--vcs-use-ignore-file=false', path],
    { cwd: tree, encoding: 'utf8', timeout: 20_000 },
  );
  if (result.error) throw result.error;
  if (result.status === null) throw new Error(`biome stopped by signal ${result.signal}`);
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

function typecheckAt(files: Record<string, string>) {
  const tree = mkdtempSync(join(tmpdir(), 'ff-tsc-'));
  tempTrees.push(tree);
  writeFileSync(join(tree, 'package.json'), '{"type":"module"}\n');
  const base = JSON.parse(readFileSync(join(root, 'tsconfig.base.json'), 'utf8'));
  base.compilerOptions.types = [];
  writeFileSync(join(tree, 'tsconfig.base.json'), JSON.stringify(base));
  const config = 'packages/editor/tsconfig.json';
  mkdirSync(dirname(join(tree, config)), { recursive: true });
  copyFileSync(join(root, config), join(tree, config));
  for (const [path, source] of Object.entries(files)) {
    mkdirSync(dirname(join(tree, path)), { recursive: true });
    writeFileSync(join(tree, path), source);
  }
  const result = spawnSync(join(root, 'node_modules', '.bin', 'tsc'), ['-p', 'packages/editor'], {
    cwd: tree,
    encoding: 'utf8',
    timeout: 20_000,
  });
  if (result.error) throw result.error;
  if (result.status === null) throw new Error(`tsc stopped by signal ${result.signal}`);
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

describe('a relative import cannot leave packages/editor', { timeout: 30_000 }, () => {
  it('compiles a file that imports nothing outside', () => {
    const result = typecheckAt({ 'packages/editor/src/dialect.ts': 'export const ok = 1;\n' });
    expect(result.output).toBe('');
    expect(result.status).toBe(0);
  });

  it('refuses the dialect importing the database package by path', () => {
    const result = typecheckAt({
      'packages/editor/src/dialect.ts':
        "import { db } from '../../db/src/client.ts';\n\nexport const value = db;\n",
      'packages/db/src/client.ts': 'export const db = 1;\n',
    });
    expect(result.output).toContain('TS6059');
    expect(result.status).not.toBe(0);
  });
});

const dialectModule = 'packages/editor/src/dialect.ts';

describe(`${dialectModule} imports no React, Jotai, DOM or workspace module`, () => {
  const message = 'The dialect imports only its own parser and serializer packages.';

  it('passes the parser packages it needs', () => {
    const result = lintAt(
      dialectModule,
      "import type { Root } from 'mdast';\nimport { directiveFromMarkdown } from 'mdast-util-directive';\nimport { gfmFootnoteFromMarkdown } from 'mdast-util-gfm-footnote';\nimport { gfmStrikethroughFromMarkdown } from 'mdast-util-gfm-strikethrough';\nimport { gfmTableFromMarkdown } from 'mdast-util-gfm-table';\nimport { gfmTaskListItemFromMarkdown } from 'mdast-util-gfm-task-list-item';\nimport { directive } from 'micromark-extension-directive';\nimport { gfmFootnote } from 'micromark-extension-gfm-footnote';\nimport { gfmStrikethrough } from 'micromark-extension-gfm-strikethrough';\nimport { gfmTable } from 'micromark-extension-gfm-table';\nimport { gfmTaskListItem } from 'micromark-extension-gfm-task-list-item';\nimport remarkParse from 'remark-parse';\nimport remarkStringify from 'remark-stringify';\nimport { unified } from 'unified';\nimport type { DialectFallback } from './types.ts';\n\nexport const used: unknown[] = [directiveFromMarkdown, gfmFootnoteFromMarkdown, gfmStrikethroughFromMarkdown, gfmTableFromMarkdown, gfmTaskListItemFromMarkdown, directive, gfmFootnote, gfmStrikethrough, gfmTable, gfmTaskListItem, remarkParse, remarkStringify, unified];\nexport type Tree = Root | DialectFallback;\n",
    );
    expect(result.output).not.toContain('lint/');
    expect(result.status).toBe(0);
  });

  it.each(['@fancyfolio/editor/core'])('refuses %s', (specifier) => {
    const result = lintAt(
      dialectModule,
      `import * as banned from '${specifier}';\n\nexport const value = banned;\n`,
    );
    expect(result.output).toContain('lint/style/noRestrictedImports');
    expect(result.output).toContain(message);
    expect(result.status).not.toBe(0);
  });

  it.each(['fetch'])('refuses the %s global', (name) => {
    const result = lintAt(dialectModule, `export const value = ${name};\n`);
    expect(result.output).toContain('lint/style/noRestrictedGlobals');
    expect(result.output).toContain(name);
    expect(result.status).not.toBe(0);
  });

  it.each(['globalThis.document'])('refuses the expression %s', (expression) => {
    const result = lintAt(dialectModule, `export const value = ${expression};\n`);
    expect(result.output).toContain('lint/style/noRestrictedGlobals');
    expect(result.status).not.toBe(0);
  });

  it.each(['bun'])('still refuses %s', (specifier) => {
    const result = lintAt(
      dialectModule,
      `import * as banned from '${specifier}';\n\nexport const value = banned;\n`,
    );
    expect(result.output).toContain(message);
    expect(result.status).not.toBe(0);
  });
});

describe('packages/editor imports no server package, database or app', () => {
  const module = 'packages/editor/src/view.ts';
  const message = 'The editor never imports a server package, the database or an app.';

  it('passes React, Jotai and the dialect outside the core', () => {
    const result = lintAt(
      module,
      "import { atom } from 'jotai';\nimport { useState } from 'react';\nimport { parseMarkdown } from './dialect.ts';\n\nexport const used = [atom, useState, parseMarkdown];\n",
    );
    expect(result.output).not.toContain('lint/');
    expect(result.status).toBe(0);
  });

  it.each(['@fancyfolio/db'])('refuses %s', (specifier) => {
    const result = lintAt(
      module,
      `import * as banned from '${specifier}';\n\nexport const value = banned;\n`,
    );
    expect(result.output).toContain('lint/style/noRestrictedImports');
    expect(result.output).toContain(message);
    expect(result.status).not.toBe(0);
  });
});

describe('packages/editor/src/core imports no React, DOM, Next or workspace package', () => {
  const module = 'packages/editor/src/core/store.ts';
  const message = 'The editor core imports no React, DOM, Next or workspace package.';

  it('passes Jotai and the dialect', () => {
    const result = lintAt(
      module,
      "import { atom } from 'jotai/vanilla';\nimport { parseMarkdown } from '../dialect.ts';\n\nexport const used = [atom, parseMarkdown];\n",
    );
    expect(result.output).not.toContain('lint/');
    expect(result.status).toBe(0);
  });

  it.each(['react'])('refuses %s', (specifier) => {
    const result = lintAt(
      module,
      `import * as banned from '${specifier}';\n\nexport const value = banned;\n`,
    );
    expect(result.output).toContain('lint/style/noRestrictedImports');
    expect(result.output).toContain(message);
    expect(result.status).not.toBe(0);
  });

  it.each(['@fancyfolio/db'])('still refuses %s', (specifier) => {
    const result = lintAt(
      module,
      `import * as banned from '${specifier}';\n\nexport const value = banned;\n`,
    );
    expect(result.output).toContain('lint/style/noRestrictedImports');
    expect(result.status).not.toBe(0);
  });

  it.each(['unified'])('refuses the markdown package %s', (specifier) => {
    const result = lintAt(
      module,
      `import * as banned from '${specifier}';\n\nexport const value = banned;\n`,
    );
    expect(result.output).toContain('The editor core reads and writes no markdown');
    expect(result.status).not.toBe(0);
  });

  it.each(['window'])('refuses the %s global', (name) => {
    const result = lintAt(module, `export const value = ${name};\n`);
    expect(result.output).toContain('lint/style/noRestrictedGlobals');
    expect(result.output).toContain(name);
    expect(result.status).not.toBe(0);
  });

  it.each(['Date.now()'])('refuses the expression %s', (expression) => {
    const result = lintAt(module, `export const value = ${expression};\n`);
    expect(result.output).toContain('lint/style/noRestrictedGlobals');
    expect(result.status).not.toBe(0);
  });
});

describe('packages/editor/src/markdown imports no React or DOM and reads no global', () => {
  const module = 'packages/editor/src/markdown/markdown.ts';

  it('passes the markdown packages and the core', () => {
    const result = lintAt(
      module,
      "import { directiveFromMarkdown } from 'mdast-util-directive';\nimport { unified } from 'unified';\nimport { docOf } from '../core/model.ts';\n\nexport const used = [directiveFromMarkdown, unified, docOf];\n",
    );
    expect(result.output).not.toContain('lint/');
    expect(result.status).toBe(0);
  });

  it.each([
    ["import * as banned from 'react';\n\nexport const value = banned;\n", 'noRestrictedImports'],
    ['export const value = window;\n', 'noRestrictedGlobals'],
  ])('refuses %j', (source, rule) => {
    const result = lintAt(module, source);
    expect(result.output).toContain(`lint/style/${rule}`);
    expect(result.status).not.toBe(0);
  });
});

describe('packages/editor/src/dom imports no React', () => {
  const module = 'packages/editor/src/dom/field.ts';
  const message = 'The editor DOM layer imports no React, Next or React binding.';

  it('passes the core and its own modules', () => {
    const result = lintAt(
      module,
      "import { createEditor } from '../core/store.ts';\nimport { place } from './selection.ts';\n\nexport const used = [createEditor, place];\n",
    );
    expect(result.output).not.toContain('lint/');
    expect(result.status).toBe(0);
  });

  it.each(['react'])('refuses %s', (specifier) => {
    const result = lintAt(
      module,
      `import * as banned from '${specifier}';\n\nexport const value = banned;\n`,
    );
    expect(result.output).toContain('lint/style/noRestrictedImports');
    expect(result.output).toContain(message);
    expect(result.status).not.toBe(0);
  });

  it.each(['@fancyfolio/db'])('still refuses %s', (specifier) => {
    const result = lintAt(
      module,
      `import * as banned from '${specifier}';\n\nexport const value = banned;\n`,
    );
    expect(result.output).toContain('lint/style/noRestrictedImports');
    expect(result.status).not.toBe(0);
  });
});

async function valueImports(entry: string) {
  const files = new Set<string>();
  const packages = new Set<string>();
  const pending = [join(root, entry)];
  for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
    if (files.has(file)) continue;
    files.add(file);
    const { code } = await transformWithOxc(readFileSync(file, 'utf8'), file);
    for (const [, specifier = ''] of code.matchAll(/(?:from|import)\s*['"]([^'"]+)['"]/g)) {
      if (specifier.startsWith('.')) pending.push(join(dirname(file), specifier));
      else packages.add(specifier);
    }
  }
  return { files: [...files].map((file) => relative(root, file)), packages: [...packages] };
}

describe('packages/editor/src/render imports no Jotai, DOM layer, editor or markdown', () => {
  const module = 'packages/editor/src/render/render.tsx';
  const message = 'The published renderer imports no Jotai, DOM layer, editor or markdown.';

  it('passes React, the core and the shared views', () => {
    const result = lintAt(
      module,
      "import { createElement } from 'react';\nimport { fromStored } from '../core/document.ts';\nimport { Code } from '../react/views.tsx';\n\nexport const used = [createElement, fromStored, Code];\n",
    );
    expect(result.output).not.toContain('lint/');
    expect(result.status).toBe(0);
  });

  it.each(['jotai'])('refuses %s', (specifier) => {
    const result = lintAt(
      module,
      `import * as banned from '${specifier}';\n\nexport const value = banned;\n`,
    );
    expect(result.output).toContain('lint/style/noRestrictedImports');
    expect(result.output).toContain(message);
    expect(result.status).not.toBe(0);
  });

  it('reaches no Jotai, DOM layer, editor, markdown or client module through its imports', async () => {
    const { files, packages } = await valueImports(module);
    expect(files).toContain('packages/editor/src/core/document.ts');
    expect(packages.filter((name) => /^(jotai|mdast|micromark|remark|unified)/.test(name))).toEqual(
      [],
    );
    expect(files.filter((file) => /\/(dom|markdown)\/|\/react\/editor\.tsx$/.test(file))).toEqual(
      [],
    );
    const client = /^\s*['"]use client['"]/;
    expect(files.filter((file) => client.test(readFileSync(join(root, file), 'utf8')))).toEqual([]);
  });
});

it('keeps the ./document entry free of Jotai, React, DOM layer and markdown imports', async () => {
  const { files, packages } = await valueImports('packages/editor/src/core/document.ts');
  expect(
    packages.filter((name) => /^(jotai|react|mdast|micromark|remark|unified)/.test(name)),
  ).toEqual([]);
  expect(files.filter((file) => /\/(dom|markdown|react|render)\//.test(file))).toEqual([]);
});

describe('packages/editor has no import cycle', () => {
  it.each([
    [
      'a value import',
      "import { history } from './history.ts';\n\nexport const ops = () => history;\n",
    ],
    [
      'a type-only import',
      "import type { History } from './history.ts';\n\nexport const ops = (value: History) => value;\n",
    ],
  ])('refuses a core module that imports back through %s', (_name, source) => {
    const result = lintAt('packages/editor/src/core/ops.ts', source, {
      'packages/editor/src/core/history.ts':
        "import { ops } from './ops.ts';\n\nexport type History = number;\nexport const history = () => ops;\n",
    });
    expect(result.output).toContain('lint/suspicious/noImportCycles');
    expect(result.status).not.toBe(0);
  });
});

const typeDeclaration =
  /^(?:export\s+)?(?:declare|type|interface|enum|namespace)\s|^export\s*\*|^export\s*\{[^}]*\btype\s/m;

async function typeFileProblem(path: string, source: string): Promise<string | undefined> {
  if (basename(path) === 'types.ts') {
    const { code } = await transformWithOxc(source, path);
    return code.trim() === 'export {};' ? undefined : `${path} holds a value`;
  }
  return typeDeclaration.test(source) ? `${path} declares or re-exports a type` : undefined;
}

describe('packages/editor declares types only in types.ts files', () => {
  it.each([
    ['a types.ts re-exporting a value', 'core/types.ts', "export { load } from './markdown.ts';\n"],
    ['a code file exporting a type alias', 'core/ops.ts', "export type Op = { type: 'a' };\n"],
    [
      'a code file declaring a local type',
      'core/ops.ts',
      'type Local = 1;\n\nexport const one: Local = 1;\n',
    ],
    ['a code file declaring an interface', 'core/ops.ts', 'interface Local {\n  one: 1;\n}\n'],
    [
      'an index re-exporting a type among values',
      'index.ts',
      "export {\n  apply,\n  type Op,\n} from './core/ops.ts';\n",
    ],
    ['an index re-exporting a whole module', 'index.ts', "export * from './core/ops.ts';\n"],
    [
      'a module augmentation outside types.ts',
      'dialect.ts',
      "declare module 'mdast' {\n  interface CodeData {\n    flag?: true;\n  }\n}\n",
    ],
  ])('refuses %s', async (_name, path, source) => {
    expect(await typeFileProblem(path, source)).toBeDefined();
  });

  it('holds for every source file of the editor package', async () => {
    const sources = join(root, 'packages', 'editor', 'src');
    const files = readdirSync(sources, { recursive: true, encoding: 'utf8' }).filter((file) =>
      /\.tsx?$/.test(file),
    );
    expect(files).toContain('index.ts');
    const problems = await Promise.all(
      files.map((file) => typeFileProblem(file, readFileSync(join(sources, file), 'utf8'))),
    );
    expect(problems.filter((problem) => problem !== undefined)).toEqual([]);
  });
});
