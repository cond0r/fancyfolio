import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..', '..');
const self = 'tests/tooling/html-sinks.test.ts';
const helper = 'apps/web/lib/json-ld.tsx';
const code = /\.[cm]?[jt]sx?$/;
const testCode = /(^|\/)tests?\/|\.(test|spec)\.[cm]?[jt]sx?$/;
const htmlSink =
  /\b(dangerouslySetInnerHTML|(inner|outer)HTML|insertAdjacentHTML|(set|parse)HTMLUnsafe|createContextualFragment|parseFromString|src[dD]oc)\b|document\s*(\.|\[\s*['"`])\s*write(ln)?\b/;

function violations(path: string, text: string): string[] {
  if (!code.test(path) || testCode.test(path) || path === helper) return [];
  return htmlSink.test(text) ? [`${path}: inserts an HTML string`] : [];
}

function read(path: string): string {
  try {
    return readFileSync(join(root, path), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return '';
    throw error;
  }
}

function repositoryFiles(): string[] {
  const listed = spawnSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    {
      cwd: root,
      encoding: 'utf8',
    },
  );
  expect(listed.status, listed.stderr).toBe(0);
  return listed.stdout.split('\0').filter((path) => path !== '');
}

describe('the HTML string sinks', () => {
  it.each([
    [helper, '<script dangerouslySetInnerHTML={{ __html: json }} />'],
    ['apps/web/test/markdown.test.ts', 'node.innerHTML = text;'],
    ['tests/e2e/site.spec.ts', 'document.body.innerHTML'],
    ['README.md', 'Only the JSON-LD helper uses dangerouslySetInnerHTML.'],
    ['apps/web/lib/text.ts', 'const innerHTMLike = 1;'],
  ])('exempts %s holding %j', (path, text) => {
    expect(violations(path, text)).toEqual([]);
  });

  it.each([
    '<div dangerouslySetInnerHTML={{ __html: html }} />',
    'node.innerHTML = text;',
    "node.insertAdjacentHTML('beforeend', text);",
    'document.write(text);',
    'range.createContextualFragment(text);',
    "node['innerHTML'] = text;",
    'Object.assign(node, { innerHTML: text });',
    'node.setHTMLUnsafe(text);',
    'Document.parseHTMLUnsafe(text);',
    "new DOMParser().parseFromString(text, 'text/html');",
    'frame.srcdoc = text;',
    '<iframe srcDoc={text} />',
    "document['writeln'](text);",
  ])('flags the HTML string sink in %j', (text) => {
    expect(violations('apps/web/lib/view.tsx', text)).toEqual([
      'apps/web/lib/view.tsx: inserts an HTML string',
    ]);
  });

  it('finds no HTML string sink outside the JSON-LD helper in the repository', () => {
    const files = repositoryFiles();
    expect(files).toContain(self);
    expect(files).toContain(helper);
    expect(files.flatMap((path) => violations(path, read(path)))).toEqual([]);
  });

  it('lets the JSON-LD helper use the React HTML prop exactly once', () => {
    expect(read(helper).match(/dangerouslySetInnerHTML/g)).toHaveLength(1);
  });
});
