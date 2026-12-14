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

function shape(editor: Editor): string[] {
  return editor.view.ids.map((id) => {
    const block = editor.view.blocks.get(id);
    return `${block?.type}:${Object.values(block?.fields ?? {}).join('|')}`;
  });
}

function importAt(markdown: string, at: number, text: string) {
  const editor = editorOf(markdown, { now: () => 0, newId: counter('n'), components, imports });
  const top = editor.view.ids[at] ?? '';
  const blockId = Object.values(editor.view.blocks.get(top)?.slots ?? {})[0]?.[0] ?? top;
  editor.store.set(editor.selection, { kind: 'text', blockId, field: 'text', from: 1, to: 1 });
  const before = shape(editor);
  const kept = editor.view.ids.map((id) => editor.view.blocks.get(id));
  return { editor, before, kept, imported: editor.paste(text, 'file') };
}

describe('paste from a file', () => {
  it.each<[string, string, number, string, string[]]>([
    [
      'inserts one line as a block at a paragraph caret',
      '# Top\n\nab\n',
      1,
      '# Title',
      ['heading:Top', 'paragraph:a', 'heading:Title', 'paragraph:b'],
    ],
    [
      'appends after the last block when the caret is not in a paragraph',
      '# Top\n\nab\n',
      0,
      '# Title\n\n> q',
      ['heading:Top', 'paragraph:ab', 'heading:Title', 'quote:'],
    ],
    [
      'appends after the last block when the caret paragraph cannot hold the file',
      '# Top\n\n> in a quote\n',
      1,
      '# Title\n\n> q',
      ['heading:Top', 'quote:', 'heading:Title', 'quote:'],
    ],
  ])('%s, keeps every block it did not split; one undo restores', (_, doc, at, text, expected) => {
    const { editor, before, kept, imported } = importAt(doc, at, text);
    expect(imported).toBe(true);
    expect(shape(editor)).toEqual(expected);
    expect(editor.view.blocks.get(editor.view.ids[0] ?? '')).toBe(kept[0]);
    editor.undo();
    expect(shape(editor)).toEqual(before);
  });

  it.each([
    ['text no import reads', '# a\n\n\u0000'],
    ['text over 20 000 characters', `# Title\n${'x'.repeat(20_000)}`],
  ])('refuses %s and leaves the document as it was', (_, text) => {
    const { editor, before, imported } = importAt('# Top\n\nab\n', 1, text);
    expect(imported).toBe(false);
    expect(shape(editor)).toEqual(before);
  });
});
