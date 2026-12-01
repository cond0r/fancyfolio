import { describe, expect, it } from 'vitest';
import { hasKeys, schema } from '../src/core/model.ts';
import { paragraph } from '../src/core/paragraph.ts';
import { createEditor } from '../src/core/store.ts';
import type { AnyComponent, Editor, Handlers, Mark, Parent, Selection } from '../src/core/types.ts';
import { codecs } from '../src/markdown/codecs.ts';
import type { AnyCodec, AnyCodecs } from '../src/markdown/types.ts';
import { join, room } from './collab.ts';
import { callout, counter, hostCodecs, metric, safeHref } from './generate.ts';

function editorAt(
  markdown: string,
  components: readonly AnyComponent[] = [],
  local: AnyCodecs = {},
): Editor {
  const options = { now: () => 0, newId: counter(), components };
  return createEditor(markdown, { ...options, codecs: { ...hostCodecs, ...local } });
}

function readers(...names: string[]): AnyCodecs {
  return Object.fromEntries(
    names.map((name): [string, AnyCodec] => [
      name,
      { ...codecs.paragraph, match: `leafDirective:${name}` },
    ]),
  );
}

function saved(editor: Editor): string {
  const result = editor.markdown();
  if (!result.ok) throw new Error(`save refused: ${JSON.stringify(result)}`);
  return result.markdown;
}

function caret(blockId: string, offset: number, to = offset): Selection {
  return { kind: 'text', blockId, field: 'text', from: offset, to };
}

function select(editor: Editor, selection: Selection) {
  editor.store.set(editor.selection, selection);
}

function idAt(editor: Editor, index: number): string {
  const id = editor.store.get(editor.ids)[index];
  if (id === undefined) throw new Error(`no block at ${index}`);
  return id;
}

function withCommands(name: string, commands: Handlers): AnyComponent {
  return {
    ...paragraph,
    name,
    commands,
  };
}

describe('the default commands', () => {
  it('starts with the caret at the start of the first block', () => {
    const editor = editorAt('# Title\n\nbody\n');
    expect(editor.store.get(editor.selection)).toEqual(caret(idAt(editor, 0), 0));
  });

  it('splits a paragraph at the caret on a break and moves the caret into the new block', () => {
    const editor = editorAt('Meetup notes\n');
    const id = idAt(editor, 0);
    select(editor, caret(id, 4));
    expect(editor.command('insertBreak', {})).toBe(true);
    expect(saved(editor)).toBe('Meet\n\nup notes\n');
    const newId = idAt(editor, 1);
    expect(editor.store.get(editor.selection)).toEqual(caret(newId, 0));
    expect(editor.undo()).toBe(true);
    expect(saved(editor)).toBe('Meetup notes\n');
  });
});

describe('the command chain', () => {
  it('runs component handlers in list order before the default and lets next() reach it', () => {
    const calls: string[] = [];
    const outer = withCommands('outer', {
      insertBreak(_context, _args, next) {
        calls.push('outer');
        const lower = next();
        return lower && { ops: lower.ops.slice(0, 1) };
      },
    });
    const inner = withCommands('inner', {
      insertBreak(context, _args, next) {
        calls.push('inner');
        const lower = next();
        const [blockId = ''] = context.doc.ids;
        return (
          lower && { ops: [{ kind: 'insertText', blockId, field: 'text', offset: 0, text: 'x' }] }
        );
      },
    });
    const editor = editorAt('ab\n', [outer, inner], readers('outer', 'inner'));
    select(editor, caret(idAt(editor, 0), 1));
    expect(editor.command('insertBreak', {})).toBe(true);
    expect(calls).toEqual(['outer', 'inner']);
    expect(saved(editor)).toBe('xab\n');
    expect(editor.store.get(editor.selection)).toEqual(caret(idAt(editor, 0), 1));
  });

  it('falls through a handler that returns undefined, calling each lower handler once', () => {
    const calls: string[] = [];
    const passing = withCommands('passing', {
      insertBreak(_context, _args, next) {
        calls.push('passing');
        next();
        return undefined;
      },
    });
    const declining = withCommands('declining', {
      insertBreak() {
        calls.push('declining');
        return undefined;
      },
    });
    const editor = editorAt('ab\n', [passing, declining], readers('passing', 'declining'));
    select(editor, caret(idAt(editor, 0), 1));
    expect(editor.command('insertBreak', {})).toBe(true);
    expect(calls).toEqual(['passing', 'declining']);
    expect(saved(editor)).toBe('a\n\nb\n');
  });
});

function blocks(...ids: string[]): Selection {
  return { kind: 'blocks', ids };
}

const plain = 'one\n\ntwo\n';
const raw = '::foo{x=1}\n\npara\n';
const rawLast = 'para\n\n::foo{x=1}\n';

describe('the default delete commands', () => {
  it.each([
    [
      'merges a block into the one before at its start',
      '# Title\n\nbody\n',
      caret('b1', 0),
      'deleteBackward',
      '# Titlebody\n',
      caret('b0', 5),
    ],
    [
      'deletes the code point before the caret',
      'a😀b\n',
      caret('b0', 3),
      'deleteBackward',
      'ab\n',
      caret('b0', 1),
    ],
    [
      'deletes a selected range backward',
      'abcd\n',
      caret('b0', 1, 3),
      'deleteBackward',
      'ad\n',
      caret('b0', 1),
    ],
    [
      'merges the next block at the end',
      'one\n\ntwo\n',
      caret('b0', 3),
      'deleteForward',
      'onetwo\n',
      caret('b0', 3),
    ],
    [
      'deletes the code point after the caret',
      'a😀b\n',
      caret('b0', 1),
      'deleteForward',
      'ab\n',
      caret('b0', 1),
    ],
    [
      'deletes a selected range',
      'abcd\n',
      caret('b0', 1, 3),
      'deleteSelection',
      'ad\n',
      caret('b0', 1),
    ],
    [
      'removes whole selected blocks',
      'one\n\ntwo\n\nthree\n',
      blocks('b0', 'b1'),
      'deleteBackward',
      'three\n',
      caret('b2', 0),
    ],
    [
      'removes the last blocks and ends on the block before',
      'one\n\ntwo\n\nthree\n',
      blocks('b1', 'b2'),
      'deleteForward',
      'one\n',
      caret('b0', 3),
    ],
    [
      'leaves one empty paragraph when every block is removed',
      'one\n\ntwo\n',
      blocks('b0', 'b1'),
      'deleteSelection',
      '',
      caret('b2', 0),
    ],
  ] as const)('%s in one undo step', (_name, markdown, selection, command, after, moved) => {
    const editor = editorAt(markdown);
    select(editor, selection);
    expect(editor.command(command, {})).toBe(true);
    expect(saved(editor)).toBe(after);
    expect(editor.store.get(editor.selection)).toEqual(moved);
    expect(editor.undo()).toBe(true);
    expect(saved(editor)).toBe(markdown);
    expect(editor.undo()).toBe(false);
  });

  it.each([
    ['deleting backward at the start of the first block', plain, caret('b0', 0), 'deleteBackward'],
    ['deleting forward at the end of the last block', plain, caret('b1', 3), 'deleteForward'],
    ['deleting a collapsed selection', plain, caret('b0', 1), 'deleteSelection'],
  ] as const)('does nothing %s', (_name, markdown, selection, command) => {
    const editor = editorAt(markdown);
    select(editor, selection);
    expect(editor.command(command, {})).toBe(false);
    expect(saved(editor)).toBe(markdown);
    expect(editor.store.get(editor.selection)).toEqual(selection);
    expect(editor.undo()).toBe(false);
  });
});

describe('raw source commands', () => {
  it('inserts a line break inside raw source in place of the selection', () => {
    const editor = editorAt(raw);
    select(editor, caret('b0', 5, 6));
    expect(editor.command('insertBreak', {})).toBe(true);
    expect(editor.doc().blocks.get('b0')?.fields.text).toBe('::foo\nx=1}');
    expect(editor.store.get(editor.ids)).toEqual(['b0', 'b1']);
    expect(editor.store.get(editor.selection)).toEqual(caret('b0', 6));
    expect(editor.undo()).toBe(true);
    expect(saved(editor)).toBe(raw);
  });

  it.each([
    [
      'backward from the block after raw source to its end',
      raw,
      caret('b1', 0),
      'deleteBackward',
      caret('b0', 10),
    ],
    [
      'forward from the end of raw source to the next block',
      raw,
      caret('b0', 10),
      'deleteForward',
      caret('b1', 0),
    ],
    [
      'backward from raw source to the end of the raw source before',
      '::foo{x=1}\n\n::bar\n',
      caret('b1', 0),
      'deleteBackward',
      caret('b0', 10),
    ],
    [
      'backward from raw source to the end of the plain text before',
      rawLast,
      caret('b1', 0),
      'deleteBackward',
      caret('b0', 4),
    ],
    [
      'forward from plain text to the start of the raw source after',
      rawLast,
      caret('b0', 4),
      'deleteForward',
      caret('b1', 0),
    ],
  ] as const)('moves the caret %s with no op', (_name, markdown, selection, command, moved) => {
    const editor = editorAt(markdown);
    select(editor, selection);
    expect(editor.command(command, {})).toBe(true);
    expect(saved(editor)).toBe(markdown);
    expect(editor.store.get(editor.selection)).toEqual(moved);
    expect(editor.undo()).toBe(false);
  });
});

describe('a refused merge', () => {
  function withPair(markdown = plain, parent: Parent = null): Editor {
    const pair: AnyComponent = {
      ...withCommands('pair', {}),
      fields: ['a', 'b'],
      labels: { a: 'A', b: 'B' },
    };
    const editor = editorAt(markdown, [pair, callout], readers('pair'));
    const block = { id: 'p', type: 'pair', props: {}, fields: { a: 'x', b: 'yz' } };
    editor.dispatch({ kind: 'insertBlock', block, parent, index: 1 });
    return editor;
  }

  const at = (field: string, offset: number): Selection => ({
    kind: 'text',
    blockId: 'p',
    field,
    from: offset,
    to: offset,
  });

  it.each([
    ['backward to the end of the last field before', caret('b1', 0), 'deleteBackward', at('b', 2)],
    ['forward to the start of the first field after', caret('b0', 3), 'deleteForward', at('a', 0)],
    [
      'backward from a later field to the end of the field before',
      at('b', 0),
      'deleteBackward',
      at('a', 1),
    ],
    [
      'forward from an earlier field to the start of the field after',
      at('a', 1),
      'deleteForward',
      at('b', 0),
    ],
    [
      'backward from its first field to the end of the block before',
      at('a', 0),
      'deleteBackward',
      caret('b0', 3),
    ],
    [
      'forward from its last field to the start of the block after',
      at('b', 2),
      'deleteForward',
      caret('b1', 0),
    ],
    [
      'on Enter from a selection to the next field',
      { ...at('a', 0), to: 1 },
      'insertBreak',
      at('b', 0),
    ],
  ] as const)('moves the caret %s with no op', (_name, selection, command, moved) => {
    const editor = withPair();
    select(editor, selection);
    expect(editor.command(command, {})).toBe(true);
    expect(editor.store.get(editor.ids)).toEqual(['b0', 'p', 'b1']);
    expect(editor.doc().blocks.get('p')?.fields).toEqual({ a: 'x', b: 'yz' });
    expect(editor.store.get(editor.selection)).toEqual(moved);
    expect(editor.undo()).toBe(true);
    expect(editor.store.get(editor.ids)).toEqual(['b0', 'b1']);
  });

  it.each([
    ['at the top level', plain, null],
    [
      'in a callout slot',
      ':::callout{tone="info"}\nInside\n:::\n',
      { blockId: 'b0', slot: 'body' },
    ],
  ] as const)(
    'inserts an empty paragraph after the block on Enter in its last field %s, in one undo step',
    (_name, markdown, parent) => {
      const editor = withPair(markdown, parent);
      const list = () =>
        parent === null ? editor.store.get(editor.ids) : editor.doc().blocks.get('b0')?.slots?.body;
      const before = list() ?? [];
      select(editor, at('b', 2));
      expect(editor.command('insertBreak', {})).toBe(true);
      expect(list()).toEqual(before.toSpliced(2, 0, 'b2'));
      expect(editor.doc().blocks.get('b2')).toEqual({
        id: 'b2',
        type: 'paragraph',
        props: {},
        fields: { text: '' },
      });
      expect(editor.store.get(editor.selection)).toEqual(caret('b2', 0));
      expect(editor.undo()).toBe(true);
      expect(list()).toEqual(before);
    },
  );
});

describe('commands inside a slot', () => {
  const toneProps = schema(
    (value): value is { readonly tone: string } =>
      hasKeys(value, ['tone']) && typeof Reflect.get(value, 'tone') === 'string',
  );
  const callout: AnyComponent = {
    name: 'callout',
    props: toneProps,
    fields: [],
    labels: {},
    slots: ['body'],
  };
  const page = 'Before.\n\n:::callout{tone="info"}\nFirst\n\nSecond\n:::\n\nAfter.\n';
  const merged = 'Before.\n\n:::callout{tone="info"}\nFirstSecond\n:::\n\nAfter.\n';

  it.each([
    ['merges a child into the child before at its start', caret('b3', 0), 'deleteBackward'],
    ['merges the next child at the end of a child', caret('b2', 5), 'deleteForward'],
  ] as const)('%s', (_name, selection, command) => {
    const editor = editorAt(page, [callout]);
    select(editor, selection);
    expect(editor.command(command, {})).toBe(true);
    expect(saved(editor)).toBe(merged);
    expect(editor.store.get(editor.selection)).toEqual(caret('b2', 5));
  });

  it.each([
    ['backward at the start of the first child', caret('b2', 0), 'deleteBackward'],
    ['forward at the end of the last child', caret('b3', 6), 'deleteForward'],
  ] as const)('stays in the slot %s', (_name, selection, command) => {
    const editor = editorAt(page, [callout]);
    select(editor, selection);
    expect(editor.command(command, {})).toBe(false);
    expect(saved(editor)).toBe(page);
    expect(editor.store.get(editor.selection)).toEqual(selection);
  });

  it.each([
    [
      'backward from the block after it to the end of its last child',
      caret('b4', 0),
      'deleteBackward',
      caret('b3', 6),
    ],
    [
      'forward from the block before it to the start of its first child',
      caret('b0', 7),
      'deleteForward',
      caret('b2', 0),
    ],
    [
      'to its first child when the block before it is removed',
      blocks('b0'),
      'deleteSelection',
      caret('b2', 0),
    ],
    [
      'to the end of its last child when the block after it is removed',
      blocks('b4'),
      'deleteSelection',
      caret('b3', 6),
    ],
  ] as const)('moves the caret into a container %s', (_name, selection, command, moved) => {
    const editor = editorAt(page, [callout]);
    select(editor, selection);
    expect(editor.command(command, {})).toBe(true);
    expect(editor.store.get(editor.selection)).toEqual(moved);
  });

  it('starts with the caret in the first child of a container that opens the document', () => {
    const editor = editorAt(':::callout{tone="info"}\nFirst\n:::\n', [callout]);
    expect(editor.store.get(editor.selection)).toEqual(caret('b1', 0));
  });

  it('removes a selected container with its children in one undo step', () => {
    const editor = editorAt(page, [callout]);
    select(editor, blocks('b0', 'b1'));
    expect(editor.command('deleteBackward', {})).toBe(true);
    expect(saved(editor)).toBe('After.\n');
    expect(editor.store.get(editor.selection)).toEqual(caret('b4', 0));
    expect(editor.undo()).toBe(true);
    expect(saved(editor)).toBe(page);
  });

  it.each([
    ['the next child when the first is removed', page, 'b2', 'b3', 0],
    ['the end of the child before when the last is removed', page, 'b3', 'b2', 5],
    [
      'a new paragraph in the slot when the only child is removed',
      'Before.\n\n:::callout{tone="info"}\nOnly\n:::\n',
      'b2',
      'b3',
      0,
    ],
  ])('puts the caret in %s', (_name, source, removed, blockId, offset) => {
    const editor = editorAt(source, [callout]);
    select(editor, blocks(removed));
    expect(editor.command('deleteSelection', {})).toBe(true);
    expect(editor.store.get(editor.selection)).toEqual(caret(blockId, offset));
    expect(editor.doc().blocks.get('b1')?.slots?.body).toContain(blockId);
  });
});

describe('typing and history commands', () => {
  it('types over a selected range and moves the caret after the text', () => {
    const editor = editorAt('abcd\n');
    select(editor, caret('b0', 1, 3));
    expect(editor.command('insertText', { text: 'XY' })).toBe(true);
    expect(saved(editor)).toBe('aXYd\n');
    expect(editor.store.get(editor.selection)).toEqual(caret('b0', 3));
    expect(editor.command('insertText', { text: '' })).toBe(false);
    select(editor, blocks('b0'));
    expect(editor.command('insertText', { text: 'z' })).toBe(false);
    expect(saved(editor)).toBe('aXYd\n');
  });

  it('undoes and redoes the history when no component claims the command', () => {
    const editor = editorAt('ab\n');
    expect(editor.command('undo', {})).toBe(false);
    select(editor, caret('b0', 2));
    editor.command('insertText', { text: 'c' });
    expect(editor.command('undo', {})).toBe(true);
    expect(saved(editor)).toBe('ab\n');
    expect(editor.command('redo', {})).toBe(true);
    expect(saved(editor)).toBe('abc\n');
    expect(editor.command('redo', {})).toBe(false);
  });

  it.each([
    ['typing', 'ab\n', caret('b0', 2), 'insertText', { text: 'c' }],
    ['a break', 'ab\n', caret('b0', 1), 'insertBreak', {}],
    ['a block removal', 'one\n\ntwo\n\nthree\n', blocks('b0', 'b1'), 'deleteSelection', {}],
  ] as const)(
    'restores the selection around %s on undo and redo',
    (_name, markdown, selection, command, args) => {
      const editor = editorAt(markdown);
      select(editor, selection);
      expect(editor.command(command, args)).toBe(true);
      const after = editor.store.get(editor.selection);
      select(editor, caret(idAt(editor, 0), 0));
      expect(editor.command('undo', {})).toBe(true);
      expect(editor.store.get(editor.selection)).toEqual(selection);
      select(editor, caret(idAt(editor, 0), 0));
      expect(editor.redo()).toBe(true);
      expect(editor.store.get(editor.selection)).toEqual(after);
    },
  );

  it('restores the selection before the first keystroke of joined typing', () => {
    const editor = editorAt('ab\n');
    select(editor, caret('b0', 2));
    editor.command('insertText', { text: 'c' });
    editor.command('insertText', { text: 'd' });
    expect(editor.undo()).toBe(true);
    expect(saved(editor)).toBe('ab\n');
    expect(editor.store.get(editor.selection)).toEqual(caret('b0', 2));
    expect(editor.redo()).toBe(true);
    expect(editor.store.get(editor.selection)).toEqual(caret('b0', 4));
  });

  it('dispatches a component result for undo instead of moving the history', () => {
    const claiming = withCommands('claiming', {
      undo: (context) => ({
        ops: [
          {
            kind: 'insertText',
            blockId: context.doc.ids[0] ?? '',
            field: 'text',
            offset: 0,
            text: 'u',
          },
        ],
      }),
    });
    const editor = editorAt('ab\n', [claiming], readers('claiming'));
    expect(editor.command('undo', {})).toBe(true);
    expect(saved(editor)).toBe('uab\n');
    expect(editor.undo()).toBe(true);
    expect(saved(editor)).toBe('ab\n');
  });
});

describe('block commands', () => {
  const components = [callout, metric];
  const page = 'Before.\n\n:::callout{tone="info"}\nFirst\n\nSecond\n:::\n\nAfter.\n';
  const inCallout = (body: string) =>
    `Before.\n\n:::callout{tone="info"}\n${body}\n:::\n\nAfter.\n`;
  const other = ':::callout{tone="info"}\nOther\n:::\n';
  const two = `${page}\n${other}`;
  const heading = { type: 'heading', props: { level: 2 } };
  const metricType = { type: 'metric', props: {} };
  const value = (blockId: string): Selection => ({
    kind: 'text',
    blockId,
    field: 'value',
    from: 0,
    to: 0,
  });

  function listed(editor: Editor): string[] {
    const { ids, blocks } = editor.doc();
    return [
      ...ids,
      ...[...blocks.values()].flatMap(({ slots }) => Object.values(slots ?? {}).flat()),
    ];
  }

  it.each<[string, string, ...Parameters<Editor['can']>, string, Selection]>([
    [
      'moves a block before a sibling',
      page,
      'moveBlockTo',
      { blockId: 'b4', target: 'b0', side: 'before' },
      'After.\n\nBefore.\n\n:::callout{tone="info"}\nFirst\n\nSecond\n:::\n',
      caret('b4', 0),
    ],
    [
      'moves a child after a sibling',
      page,
      'moveBlockTo',
      { blockId: 'b2', target: 'b3', side: 'after' },
      inCallout('Second\n\nFirst'),
      caret('b2', 0),
    ],
    [
      'moves a block into a callout',
      page,
      'moveBlockTo',
      { blockId: 'b0', target: 'b2', side: 'before' },
      ':::callout{tone="info"}\nBefore.\n\nFirst\n\nSecond\n:::\n\nAfter.\n',
      caret('b0', 0),
    ],
    [
      'moves a first child up above its callout',
      page,
      'moveBlockTo',
      { blockId: 'b2', target: 'b1', side: 'before' },
      'Before.\n\nFirst\n\n:::callout{tone="info"}\nSecond\n:::\n\nAfter.\n',
      caret('b2', 0),
    ],
    [
      'moves a child from one callout into another',
      two,
      'moveBlockTo',
      { blockId: 'b3', target: 'b6', side: 'after' },
      `${inCallout('First')}\n:::callout{tone="info"}\nOther\n\nSecond\n:::\n`,
      caret('b3', 0),
    ],
    [
      'duplicates a block',
      page,
      'duplicateBlock',
      { blockId: 'b0' },
      `Before.\n\n${page}`,
      caret('b0', 0),
    ],
    [
      'duplicates a child',
      page,
      'duplicateBlock',
      { blockId: 'b3' },
      inCallout('First\n\nSecond\n\nSecond'),
      caret('b0', 0),
    ],
    [
      'inserts an empty metric after a block',
      page,
      'insertBlockAfter',
      { blockId: 'b0', ...metricType },
      page.replace('\n\n', '\n\n::metric\n\n'),
      value('b5'),
    ],
    [
      'inserts an empty heading after a child',
      page,
      'insertBlockAfter',
      { blockId: 'b2', ...heading },
      inCallout('First\n\n##\n\nSecond'),
      caret('b5', 0),
    ],
    [
      'inserts a callout holding one empty paragraph',
      page,
      'insertBlockAfter',
      { blockId: 'b4', type: 'callout', props: { tone: 'info' } },
      `${page}\n:::callout{tone="info"}\n:::\n`,
      caret('b6', 0),
    ],
    [
      'turns a paragraph into a heading, keeping its text',
      page,
      'turnInto',
      { blockId: 'b0', ...heading, replace: false },
      `## ${page}`,
      caret('b0', 0),
    ],
    [
      'turns a child into a heading',
      page,
      'turnInto',
      { blockId: 'b3', ...heading, replace: false },
      inCallout('First\n\n## Second'),
      caret('b3', 0),
    ],
    [
      'replaces the text when turning into another type',
      '/me\n',
      'turnInto',
      { blockId: 'b0', ...metricType, replace: true },
      '::metric\n',
      value('b0'),
    ],
    [
      'turns a paragraph into a callout holding one empty paragraph',
      page,
      'turnInto',
      { blockId: 'b4', type: 'callout', props: { tone: 'info' }, replace: true },
      page.replace('After.', ':::callout{tone="info"}\n:::'),
      { kind: 'blocks', ids: ['b4'] },
    ],
  ])('%s, as one step with one undo', (_name, source, name, args, markdown, selection) => {
    const { adapter, sent } = join(room(source, components));
    const shared = createEditor(source, {
      now: () => 0,
      newId: counter(),
      components,
      codecs: hostCodecs,
      collab: adapter,
    });
    for (const editor of [editorAt(source, components), shared]) {
      expect([editor.can(name, args), editor.command(name, args)]).toEqual([true, true]);
      expect(saved(editor)).toBe(markdown);
      expect(editor.store.get(editor.selection)).toEqual(selection);
      expect(listed(editor)).toEqual([...new Set(listed(editor))]);
      expect(
        [...editor.doc().blocks.values()].filter(({ slots }) =>
          Object.values(slots ?? {}).some((list) => list.length === 0),
        ),
      ).toEqual([]);
      expect(editor.undo()).toBe(true);
      expect(saved(editor)).toBe(source);
    }
    expect(sent).toHaveLength(1);
  });

  it.each<[string, string, ...Parameters<Editor['can']>]>([
    [
      'a callout into a callout',
      two,
      'moveBlockTo',
      { blockId: 'b5', target: 'b2', side: 'before' },
    ],
    [
      'a block onto its own child',
      page,
      'moveBlockTo',
      { blockId: 'b1', target: 'b2', side: 'after' },
    ],
    ['a block onto itself', page, 'moveBlockTo', { blockId: 'b4', target: 'b4', side: 'after' }],
    [
      'a block onto its current place',
      page,
      'moveBlockTo',
      { blockId: 'b2', target: 'b3', side: 'before' },
    ],
    [
      'a paragraph with text into a metric',
      page,
      'turnInto',
      { blockId: 'b0', ...metricType, replace: false },
    ],
    [
      'a callout with children into a paragraph',
      page,
      'turnInto',
      { blockId: 'b1', type: 'paragraph', props: {}, replace: false },
    ],
  ])('refuses %s, changing nothing', (_name, source, name, args) => {
    const editor = editorAt(source, components);
    const before = [editor.doc(), editor.store.get(editor.selection)];
    expect([editor.can(name, args), editor.command(name, args), editor.undo()]).toEqual([
      false,
      false,
      false,
    ]);
    expect([editor.doc(), editor.store.get(editor.selection)]).toEqual(before);
  });

  it('duplicates a callout with its children under new ids', () => {
    const editor = editorAt(page, components);
    const original = editor.doc();
    expect(editor.command('duplicateBlock', { blockId: 'b1' })).toBe(true);
    const { ids, blocks } = editor.doc();
    expect(ids).toEqual(['b0', 'b1', 'b5', 'b4']);
    expect(['b1', 'b2', 'b3'].map((id) => blocks.get(id))).toEqual(
      ['b1', 'b2', 'b3'].map((id) => original.blocks.get(id)),
    );
    expect(blocks.get('b5')?.slots).toEqual({ body: ['b6', 'b7'] });
    expect(['b6', 'b7'].map((id) => blocks.get(id)?.fields)).toEqual([
      { text: 'First' },
      { text: 'Second' },
    ]);
  });
});

describe('mark commands', () => {
  function markedAt(markdown: string): Editor {
    return createEditor(markdown, { now: () => 0, newId: counter(), safeHref });
  }

  const red = (from: number, to: number): Mark => ({ type: 'color', from, to, color: 'red' });

  it.each<[string, string, Selection, ...Parameters<Editor['can']>, string]>([
    [
      'bolds a partly bold range whole',
      'a **bc** d\n',
      caret('b0', 0, 4),
      'toggleMark',
      { mark: 'bold' },
      '**a bc** d\n',
    ],
    [
      'unbolds an all bold range',
      'a **bc** d\n',
      caret('b0', 2, 4),
      'toggleMark',
      { mark: 'bold' },
      'a bc d\n',
    ],
    [
      'uppercases and keeps the marks',
      '**groß** *und* klein\n',
      caret('b0', 0, 14),
      'setCase',
      { to: 'upper' },
      '**GROSS** *UND* KLEIN\n',
    ],
    [
      'lowercases and keeps the marks',
      '**API** Docs\n',
      caret('b0', 0, 8),
      'setCase',
      { to: 'lower' },
      '**api** docs\n',
    ],
    [
      'capitalizes words and keeps the marks',
      'the **API** docs\n',
      caret('b0', 0, 12),
      'setCase',
      { to: 'capitalize' },
      'The **API** Docs\n',
    ],
    [
      'links a range',
      'see docs\n',
      caret('b0', 4, 8),
      'setLink',
      { href: 'https://example.test' },
      'see [docs](https://example.test)\n',
    ],
    [
      'unlinks a range',
      'see [docs](https://example.test)\n',
      caret('b0', 4, 8),
      'setLink',
      { href: null },
      'see docs\n',
    ],
    [
      'types bold at the end of a bold mark',
      '**ab** c\n',
      caret('b0', 2),
      'insertText',
      { text: 'x' },
      '**abx** c\n',
    ],
    [
      'types plain at the end of a code mark',
      '`ab` c\n',
      caret('b0', 2),
      'insertText',
      { text: 'x' },
      '`ab`x c\n',
    ],
    [
      'pastes a line break into code without code on it',
      'x `cd` y\n',
      caret('b0', 3),
      'insertText',
      { text: 'a\nb' },
      'x `ca`\n`bd` y\n',
    ],
    [
      'highlights a partly highlighted range whole',
      'a ==bc== d\n',
      caret('b0', 0, 4),
      'toggleMark',
      { mark: 'highlight' },
      '==a bc== d\n',
    ],
    [
      'types at the end of a highlight',
      '==ab== c\n',
      caret('b0', 2),
      'insertText',
      { text: 'x' },
      '==abx== c\n',
    ],
    [
      'colours a partly red range all blue',
      'a :color[bc]{tone="red"} d\n',
      caret('b0', 0, 4),
      'setColor',
      { color: 'blue' },
      ':color[a bc]{tone="blue"} d\n',
    ],
    [
      'clears a colour',
      ':color[bc]{tone="red"} d\n',
      caret('b0', 0, 2),
      'setColor',
      { color: null },
      'bc d\n',
    ],
    [
      'types at the end of a colour',
      ':color[ab]{tone="red"} c\n',
      caret('b0', 2),
      'insertText',
      { text: 'x' },
      ':color[abx]{tone="red"} c\n',
    ],
    [
      'merges touching equal colours',
      'ab\n',
      caret('b0', 2),
      'insertText',
      { text: 'xy', marks: [red(0, 1), red(1, 2)] },
      'ab:color[xy]{tone="red"}\n',
    ],
    [
      'keeps touching different colours apart',
      'ab\n',
      caret('b0', 2),
      'insertText',
      { text: 'xy', marks: [red(0, 1), { ...red(1, 2), color: 'blue' }] },
      'ab:color[x]{tone="red"}:color[y]{tone="blue"}\n',
    ],
  ])('%s in one undo step', (_name, source, selection, name, args, markdown) => {
    const editor = markedAt(source);
    select(editor, selection);
    expect(editor.command(name, args)).toBe(true);
    expect(saved(editor)).toBe(markdown);
    expect(editor.undo()).toBe(true);
    expect(saved(editor)).toBe(source);
  });

  it.each<[string, string, Selection, ...Parameters<Editor['can']>]>([
    ['code over a line break', 'a\nb\n', caret('b0', 0, 3), 'toggleMark', { mark: 'code' }],
    [
      'a link safeHref refuses',
      'see docs\n',
      caret('b0', 4, 8),
      'setLink',
      { href: 'javascript:alert(1)' },
    ],
    [
      'a colour on a bold mark',
      'ab\n',
      caret('b0', 2),
      'insertText',
      { text: 'x', marks: [{ ...red(0, 1), type: 'bold' }] },
    ],
    [
      'a colour off the palette',
      'ab\n',
      caret('b0', 2),
      'insertText',
      { text: 'x', marks: [{ ...red(0, 1), color: 'pink' }] },
    ],
    [
      'a colour over code with an unbalanced bracket',
      'ab\n',
      caret('b0', 2),
      'insertText',
      { text: 'x]', marks: [{ type: 'code', from: 0, to: 2 }, red(0, 2)] },
    ],
    [
      'a colour over code 33 brackets deep',
      'ab\n',
      caret('b0', 2),
      'insertText',
      {
        text: `${'['.repeat(33)}${']'.repeat(33)}`,
        marks: [{ type: 'code', from: 0, to: 66 }, red(0, 66)],
      },
    ],
    [
      'a colour over 1000 escaped brackets and backslashes',
      'ab\n',
      caret('b0', 2),
      'insertText',
      { text: '\\['.repeat(500), marks: [red(0, 1000)] },
    ],
    [
      'overlapping colours',
      'ab\n',
      caret('b0', 2),
      'insertText',
      { text: 'xy', marks: [red(0, 2), { ...red(1, 2), color: 'blue' }] },
    ],
  ])('refuses %s and changes nothing', (_name, source, selection, name, args) => {
    const editor = markedAt(source);
    select(editor, selection);
    expect(editor.command(name, args)).toBe(false);
    expect(saved(editor)).toBe(source);
  });

  it('changes the case only over the characters that change', () => {
    const source = 'API docs here\n';
    const { adapter, sent } = join(room(source, []));
    const editor = createEditor(source, { now: () => 0, newId: counter(), collab: adapter });
    select(editor, caret('b0', 0, 13));
    expect(editor.command('setCase', { to: 'capitalize' })).toBe(true);
    const at = (offset: number, text: string) => [
      { kind: 'deleteText', blockId: 'b0', field: 'text', from: offset, to: offset + 1 },
      { kind: 'insertText', blockId: 'b0', field: 'text', offset, text },
    ];
    expect(sent).toEqual([[...at(9, 'H'), ...at(4, 'D')]]);
    expect(editor.store.get(editor.selection)).toEqual(caret('b0', 0, 13));
  });
});
