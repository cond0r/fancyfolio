import { describe, expect, it } from 'vitest';
import { code } from '../src/core/code.ts';
import { divider } from '../src/core/divider.ts';
import { list } from '../src/core/list.ts';
import { quote } from '../src/core/quote.ts';
import type { AnyComponent, Editor, ImportAdapter } from '../src/core/types.ts';
import { markdownImport } from '../src/markdown/import.ts';
import { editorOf, markdownOf } from './editor.ts';
import { callout, counter, hostCodecs, metric } from './generate.ts';

const all = [list, quote, code, divider, callout, metric];
const typing = [markdownImport()];

function editorAt(
  markdown: string,
  [index, offset, field = 'text']: readonly [number, number, string?],
  components: readonly AnyComponent[] = all,
  imports: readonly ImportAdapter[] = typing,
): Editor {
  const options = { now: () => 0, newId: counter('n'), components, imports, codecs: hostCodecs };
  const editor = editorOf(markdown, options);
  const blockId = [...editor.doc().blocks.keys()][index] ?? '';
  editor.store.set(editor.selection, { kind: 'text', blockId, field, from: offset, to: offset });
  return editor;
}

function press(editor: Editor, keys: string) {
  for (const key of keys) {
    const done =
      key === '\n'
        ? editor.command('insertBreak', {})
        : editor.command('insertText', { text: key });
    expect(done, JSON.stringify(key)).toBe(true);
  }
}

function saved(editor: Editor): string {
  const result = markdownOf(editor);
  if (!result.ok) throw new Error(`save refused: ${JSON.stringify(result)}`);
  return result.markdown;
}

describe('block shortcuts', () => {
  it.each<[string, string, [number, number], string, string, string]>([
    ['"- " keeps marks', '**b** c\n', [0, 0], '- ', '- x**b** c\n', '-**b** c\n'],
    ['"* " makes a bullet item', 'a\n', [0, 0], '* ', '- xa\n', '\\*a\n'],
    ['"1. " makes a numbered item', 'a\n', [0, 0], '1. ', '1. xa\n', '1.a\n'],
    ['"> " wraps it in a quote', 'p\n\na\n', [1, 0], '> ', 'p\n\n> xa\n', 'p\n\n\\>a\n'],
    ['"```ts" Enter makes code', '\\`\\`\\`ts\n', [0, 5], '\n', '```ts\nx\n```\n', '\\`\\`\\`ts\n'],
    ['"```" Enter makes code', 'a\n', [0, 1], '\n```\n', 'a\n\n```\nx\n```\n', 'a\n\n\\`\\`\\`\n'],
    ['"---" Enter: divider', '\\---\n\nb\n', [0, 3], '\n', '---\n\nx\n\nb\n', '\\---\n\nb\n'],
  ])('%s; one undo returns the trigger', (_, markdown, at, keys, expected, undone) => {
    const editor = editorAt(markdown, at);
    press(editor, `${keys}x`);
    expect(saved(editor)).toBe(expected);
    expect(editor.undo()).toBe(true);
    expect(editor.undo()).toBe(true);
    expect(saved(editor)).toBe(undone);
  });

  it.each<
    [string, string, [number, number, string?], string, string, AnyComponent[]?, ImportAdapter[]?]
  >([
    ['mid-text', 'ab\n', [0, 1], '- ', 'a- b\n'],
    ['Enter mid-text', '\\---\n', [0, 1], '\n', '\\-\n\n\\--\n'],
    ['in a heading', '# a\n', [0, 0], '- ', '# - a\n'],
    ['in an item', '- a\n', [0, 0], '> ', '- \\> a\n'],
    ['in code', '```\na\n```\n', [0, 0], '---\n', '```\n---\na\n```\n'],
    ['in a metric', '::metric{value="a"}\n', [0, 0, 'value'], '1. ', '::metric{value="1. a"}\n'],
    [
      '"> " in a callout',
      ':::callout{tone="info"}\na\n:::\n',
      [1, 0],
      '> ',
      ':::callout{tone="info"}\n\\> a\n:::\n',
    ],
    ['"> " in a quote', '> a\n', [1, 0], '> ', '> \\> a\n'],
    ['Enter after a language code refuses', '\\`\\`\\`a b\n', [0, 6], '\nx', '\\`\\`\\`a b\n\nx\n'],
    ['for a block the host does not list', 'a\n', [0, 0], '- ', '\\- a\n', []],
    ['without an import adapter', 'a\n', [0, 0], '- ', '\\- a\n', all, []],
  ])('types the keys as usual %s', (_, markdown, at, keys, expected, components, imports) => {
    const editor = editorAt(markdown, at, components, imports);
    press(editor, keys);
    expect(saved(editor)).toBe(expected);
  });
});
