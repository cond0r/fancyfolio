import { describe, expect, it } from 'vitest';
import { list } from '../src/core/list.ts';
import { quote } from '../src/core/quote.ts';
import { registryOf } from '../src/core/registry.ts';
import type { Editor } from '../src/core/types.ts';
import { markdownImport } from '../src/markdown/import.ts';
import { editorOf } from './editor.ts';
import { counter, safeHref } from './generate.ts';

const components = [list, quote];
const imports = [markdownImport({ registry: registryOf(components, safeHref) })];
const long = `# Title\n${'x'.repeat(20_000)}`;

function shape(editor: Editor): string[] {
  return [...editor.doc().blocks.values()].map(
    ({ type, fields }) => `${type}:${Object.values(fields).join('|')}`,
  );
}

describe('paste', () => {
  it.each<[string, string, string, string[]]>([
    [
      'inserts markdown blocks between the split halves',
      'ab\n',
      '# Title\n\n- a\n- b',
      ['paragraph:a', 'heading:Title', 'listItem:a', 'listItem:b', 'paragraph:b'],
    ],
    [
      'inserts a quote with its children',
      'ab\n',
      '> q\n\nr',
      ['paragraph:a', 'quote:', 'paragraph:q', 'paragraph:r', 'paragraph:b'],
    ],
    ['inserts one line as text', 'ab\n', '# Title', ['paragraph:a# Titleb']],
    ['inserts over 20 000 characters as text unparsed', 'ab\n', long, [`paragraph:a${long}b`]],
    [
      'keeps an unsafe link as raw text',
      'ab\n',
      '[x](javascript:alert(1))\n\nc',
      ['paragraph:a', 'raw:[x](javascript:alert(1))', 'paragraph:c', 'paragraph:b'],
    ],
    ['inserts nothing for text with a NUL', 'ab\n', '# a\n\n\u0000', ['paragraph:ab']],
    [
      'inserts blocks the slot refuses as text',
      '> ab\n',
      '> q\n\nr',
      ['quote:', 'paragraph:a> q\n\nrb'],
    ],
  ])('%s; one undo restores the document', (_, markdown, text, expected) => {
    pasteAt(markdown, text, 1, 1, expected);
  });

  it.each<[string, number, number, string[]]>([
    ['at the start inserts before it', 0, 0, ['heading:Title', 'listItem:a', 'paragraph:ab']],
    ['at the end inserts after it', 2, 2, ['paragraph:ab', 'heading:Title', 'listItem:a']],
    ['over the whole of it replaces it', 0, 2, ['heading:Title', 'listItem:a']],
  ])('%s, leaving no empty paragraph; one undo restores it', (_, from, to, expected) => {
    pasteAt('ab\n', '# Title\n\n- a', from, to, expected);
  });
});

function pasteAt(markdown: string, text: string, from: number, to: number, expected: string[]) {
  const editor = editorOf(markdown, { now: () => 0, newId: counter('n'), components, imports });
  const before = shape(editor);
  const blockId = [...editor.doc().blocks.keys()].at(-1) ?? '';
  editor.store.set(editor.selection, { kind: 'text', blockId, field: 'text', from, to });
  editor.paste(text);
  expect(shape(editor)).toEqual(expected);
  editor.undo();
  expect(shape(editor)).toEqual(before);
}
