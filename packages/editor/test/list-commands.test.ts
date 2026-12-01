import { describe, expect, it } from 'vitest';
import { list } from '../src/core/list.ts';
import { createEditor } from '../src/core/store.ts';
import type { Editor } from '../src/core/types.ts';
import { callout, counter, hostCodecs } from './generate.ts';

type Step = 'insertBreak' | 'deleteBackward' | 'indent' | 'outdent' | { readonly typed: string };

function editorAt(markdown: string, index: number, offset: number, to = offset): Editor {
  const editor = createEditor(markdown, {
    now: () => 0,
    newId: counter('n'),
    components: [list, callout],
    codecs: hostCodecs,
  });
  const all = [...editor.doc().blocks.keys()];
  const blockId = all[index] ?? '';
  editor.store.set(editor.selection, { kind: 'text', blockId, field: 'text', from: offset, to });
  return editor;
}

function saved(editor: Editor): string {
  const result = editor.markdown();
  if (!result.ok) throw new Error(`save refused: ${JSON.stringify(result)}`);
  return result.markdown;
}

describe('editing list items', () => {
  it.each<[string, string, [number, number, number?], readonly Step[], string]>([
    [
      'Enter splits an item and its marks into one of the same kind and depth',
      '1. a\n   1. **bold**\n',
      [1, 2],
      ['insertBreak', { typed: 'x' }],
      '1. a\n   1. **bo**\n   2. x**ld**\n',
    ],
    [
      'Enter over a selection replaces it and splits there',
      '- abcd\n',
      [0, 1, 3],
      ['insertBreak'],
      '- a\n- d\n',
    ],
    [
      'Enter in an empty nested item outdents it',
      '- a\n  - b\n',
      [1, 1],
      ['insertBreak', 'insertBreak', { typed: 'c' }],
      '- a\n  - b\n- c\n',
    ],
    [
      'Enter in an empty item at depth 0 makes it a paragraph',
      '- a\n-\n- c\n',
      [1, 0],
      ['insertBreak', { typed: 'b' }],
      '- a\n\nb\n\n- c\n',
    ],
    [
      'Enter then Tab nests the new item, which saves before and after typing',
      '- a\n',
      [0, 1],
      ['insertBreak', 'indent', { typed: 'b' }],
      '- a\n  - b\n',
    ],
    [
      'Backspace at the start outdents, then makes a paragraph with text and marks',
      '- a\n  - *b*\n',
      [1, 0],
      ['deleteBackward', 'deleteBackward'],
      '- a\n\n*b*\n',
    ],
    [
      'Tab indents to one level under the item before, Shift+Tab outdents',
      '- a\n  - b\n- c\n',
      [2, 0],
      ['indent', 'indent', 'outdent'],
      '- a\n  - b\n  - c\n',
    ],
    [
      'Tab in a callout',
      ':::callout{tone="info"}\n- a\n- b\n:::\n',
      [2, 1],
      ['indent'],
      ':::callout{tone="info"}\n- a\n  - b\n:::\n',
    ],
  ])('%s; one undo each', (_, markdown, [index, offset, to], steps, expected) => {
    const editor = editorAt(markdown, index, offset, to);
    for (const step of steps) {
      const done =
        typeof step === 'string'
          ? editor.command(step, {})
          : editor.command('insertText', { text: step.typed });
      expect(done, JSON.stringify(step)).toBe(true);
    }
    expect(saved(editor)).toBe(expected);
    for (const step of steps) expect(editor.undo(), JSON.stringify(step)).toBe(true);
    expect(saved(editor)).toBe(markdown);
    expect(editor.undo()).toBe(false);
  });

  it.each<[string, string, number, 'indent' | 'outdent']>([
    ['Tab on the first item', '- a\n- b\n', 0, 'indent'],
    ['Tab one level under the item before', '- a\n  - b\n', 1, 'indent'],
    [
      'Tab at depth 5',
      '- a\n  - b\n    - c\n      - d\n        - e\n          - f\n          - g\n',
      6,
      'indent',
    ],
    ['Tab after another block', 'p\n\n- a\n', 1, 'indent'],
    ['Tab in a paragraph', '- a\n\np\n', 1, 'indent'],
    ['Shift+Tab at depth 0', '- a\n- b\n', 1, 'outdent'],
  ])('leaves %s unchanged and unclaimed', (_, markdown, index, command) => {
    const editor = editorAt(markdown, index, 0);
    expect(editor.command(command, {})).toBe(false);
    expect(saved(editor)).toBe(markdown);
  });
});
