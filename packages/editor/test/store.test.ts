import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { toStored } from '../src/core/document.ts';
import { emptyHistory, record, redo, undo } from '../src/core/history.ts';
import { hasKeys, noProps, schema } from '../src/core/model.ts';
import { apply } from '../src/core/ops.ts';
import { paragraph } from '../src/core/paragraph.ts';
import { registryOf } from '../src/core/registry.ts';
import { createEditor } from '../src/core/store.ts';
import type {
  AnyComponent,
  Block,
  Component,
  Doc,
  Editor,
  Op,
  Selection,
  Stored,
  StoredDocument,
} from '../src/core/types.ts';
import { codecs } from '../src/markdown/codecs.ts';
import { fromMarkdown } from '../src/markdown/markdown.ts';
import { textNodes } from '../src/markdown/mdast.ts';
import type { AnyCodec, AnyCodecs, Codec } from '../src/markdown/types.ts';
import { Status } from '../src/react/status.tsx';
import { join, room } from './collab.ts';
import { editorOf, markdownOf } from './editor.ts';
import {
  answeringLater,
  callout,
  counter,
  docProblems,
  hostCodecs,
  kinds,
  marked,
  metric,
  randomOp,
  seeded,
  seeds,
  snapshot,
} from './generate.ts';

function editorAt(markdown: string, clock = { now: 0 }): Editor {
  return editorOf(markdown, { now: () => clock.now, newId: counter() });
}

const statusOf = (editor: Editor) =>
  renderToStaticMarkup(createElement(Status, { editor })).replace(/<[^>]+>/g, '');

function saved(editor: Editor): string {
  const result = markdownOf(editor);
  if (!result.ok) throw new Error(`save refused: ${JSON.stringify(result)}`);
  return result.markdown;
}

const body = '# Title\n\nMeet at 10:30\n\n| a |\n| - |\n| 1 |\n';

function insertAt(blockId: string, offset: number, text: string): Op {
  return { kind: 'insertText', blockId, field: 'text', offset, text };
}

function cut(blockId: string, offset: number, newId: string): Op {
  return {
    kind: 'splitBlock',
    blockId,
    field: 'text',
    offset,
    newId,
    type: 'paragraph',
    props: {},
  };
}

function idAt(editor: Editor, index: number): string {
  const id = editor.store.get(editor.ids)[index];
  if (id === undefined) throw new Error(`no block at ${index}`);
  return id;
}

function state(editor: Editor) {
  const ids = editor.store.get(editor.ids);
  const blocks = ids.map((id) => {
    const atom = editor.blocks.get(id);
    if (atom === undefined) throw new Error(`no atom for ${id}`);
    return editor.store.get(atom);
  });
  return { ids, blocks };
}

describe('the editor store', () => {
  it('loads markdown into one atom per block and saves it back', () => {
    const editor = editorAt(body);
    expect(editor.store.get(editor.ids)).toHaveLength(3);
    expect([...editor.blocks.keys()]).toEqual(editor.store.get(editor.ids));
    expect(saved(editor)).toBe(body);
  });

  it('keeps every editor in its own store', () => {
    const one = editorAt('one\n');
    const two = editorAt('two\n');
    one.dispatch(insertAt(idAt(one, 0), 3, '!'));
    expect(saved(one)).toBe('one!\n');
    expect(saved(two)).toBe('two\n');
    expect(one.store).not.toBe(two.store);
  });

  it.each([
    ['a top-level paragraph', 'b0', 'text'],
    ['a callout child', 'b2', 'text'],
    ['a metric field', 'b3', 'value'],
  ])('writes only the atom of %s when its text changes', (_name, id, field) => {
    const page = 'Intro\n\n:::callout{tone="info"}\nInside\n:::\n\n::metric{value="42%"}\n';
    const components = [callout, metric];
    const options = { now: () => 0, newId: counter(), components, codecs: hostCodecs };
    const editor = editorOf(page, options);
    const seen: string[] = [];
    for (const [each, atom] of editor.blocks) editor.store.sub(atom, () => seen.push(each));
    let orders = 0;
    editor.store.sub(editor.ids, () => {
      orders += 1;
    });
    editor.dispatch({ kind: 'insertText', blockId: id, field, offset: 0, text: 'x' });
    expect(seen).toEqual([id]);
    expect(orders).toBe(0);
  });

  it('starts from a stored document with its block ids', () => {
    const page = 'Intro\n\n:::callout{tone="info"}\nInside\n:::\n';
    const doc = fromMarkdown(page, {
      newId: counter('r'),
      registry: registryOf([callout]),
      codecs: hostCodecs,
    });
    const options = { now: () => 0, newId: counter(), components: [callout], codecs: hostCodecs };
    const editor = editorOf(doc, options);
    expect(editor.doc().ids).toEqual(['r0', 'r1']);
    expect(editor.doc().blocks).toEqual(doc.blocks);
    expect(saved(editor)).toBe(page);
    expect(editor.undo()).toBe(false);
  });

  it.each([
    ['an unknown type', { type: 'chart', props: {} }],
    ['props that fail its schema', { type: 'heading', props: { level: 9 } }],
  ])('opens a stored document holding a block with %s read-only', async (_name, kind) => {
    const kept = { id: 'k', type: 'paragraph', props: {}, fields: { text: 'Kept' } };
    const blocks = [kept, { id: 'x', ...kind, fields: { text: 'x' } }];
    const sent: StoredDocument[] = [];
    const editor = createEditor(
      { format: 1, blocks },
      {
        now: () => 0,
        newId: counter(),
        version: 'v1',
        onSave(doc) {
          sent.push(doc);
          return Promise.resolve({ ok: true, version: 'v2' });
        },
      },
    );
    const refused = { ok: false, reason: 'invalid', blockIds: ['x'] };
    expect(editor.doc().ids).toEqual(['k']);
    expect(editor.command('insertText', { text: 'y' })).toBe(false);
    expect(await editor.save()).toEqual(refused);
    expect(sent).toEqual([]);
    expect(editor.store.get(editor.saveState)).toEqual({ refused, readOnly: true });
    expect(statusOf(editor)).toBe('Read only: invalid block x');
  });

  const plain = { id: 'p', type: 'paragraph', props: {}, fields: { text: 'ab' } };
  it.each([
    ['1 000 blocks', Array.from({ length: 1_001 }, (_, i) => ({ ...plain, id: `p${i}` }))],
    ['500 marks in a field', [{ ...plain, marks: { text: Array(501).fill({ type: 'bold' }) } }]],
  ])('opens a stored document over %s read-only and names the cap', (cap, blocks) => {
    const editor = createEditor({ format: 1, blocks }, { now: () => 0, newId: counter() });
    expect(statusOf(editor)).toBe(`Read only: over ${cap}`);
  });

  it('adds the new block atom before the order lists it and drops it after', () => {
    const editor = editorAt('ab\n');
    const id = idAt(editor, 0);
    const missing: string[] = [];
    editor.store.sub(editor.ids, () => {
      for (const each of editor.store.get(editor.ids)) {
        if (!editor.blocks.has(each)) missing.push(each);
      }
    });
    editor.dispatch(cut(id, 1, 'n'));
    expect(state(editor).blocks.map((block) => block.fields.text)).toEqual(['a', 'b']);
    editor.dispatch({ kind: 'mergeBlocks', blockId: 'n' });
    expect(missing).toEqual([]);
    expect([...editor.blocks.keys()]).toEqual([id]);
  });

  it('refuses a bad op without changing a thing', () => {
    const editor = editorAt(body);
    const before = state(editor);
    expect(() => editor.dispatch({ kind: 'mergeBlocks', blockId: idAt(editor, 0) })).toThrow(
      RangeError,
    );
    expect(state(editor)).toEqual(before);
    expect(editor.undo()).toBe(false);
  });

  it.each([
    ['a second paragraph', [paragraph], {}],
    ['a second heading reader', [{ ...paragraph, name: 'title' }], { title: codecs.heading }],
    ['a component named raw', [{ ...paragraph, name: 'raw' }], { raw: codecs.heading }],
    [
      'two components named the same',
      [
        { ...paragraph, name: 'note' },
        { ...paragraph, name: 'note' },
      ],
      { note: { ...codecs.paragraph, match: 'leafDirective:a' } },
    ],
    [
      'a component with a repeated field',
      [{ ...paragraph, name: 'pair', fields: ['text', 'text'] }],
      { pair: { ...codecs.paragraph, match: 'leafDirective:pair' } },
    ],
    ['a component with no codec', [{ ...paragraph, name: 'note' }], {}],
  ] satisfies [string, AnyComponent[], AnyCodecs][])(
    'refuses to start with %s',
    (_name, components, codecs) => {
      const options = { now: () => 0, newId: counter(), components, codecs };
      expect(() => editorOf(body, options)).toThrow(RangeError);
    },
  );

  it('reads and writes a host component through its codec, and its misfits as raw', () => {
    const tones = ['info', 'warning'];
    const note: Component<'note', { tone: string }, 'text'> = {
      name: 'note',
      props: schema(
        (value): value is { tone: string } =>
          hasKeys(value, ['tone']) && tones.includes(Reflect.get(value, 'tone')),
      ),
      fields: ['text'],
      labels: { text: 'Note' },
    };
    const codec: Codec<{ tone: string }, 'text'> = {
      match: 'leafDirective:note',
      read(node) {
        if (node.type !== 'leafDirective') return undefined;
        const { tone, ...others } = node.attributes ?? {};
        const [label, ...rest] = node.children;
        if (typeof tone !== 'string' || Object.keys(others).length > 0) return undefined;
        if (rest.length > 0 || (label !== undefined && label.type !== 'text')) return undefined;
        return { props: { tone }, fields: { text: label?.value ?? '' } };
      },
      write: (block) => ({
        type: 'leafDirective',
        name: 'note',
        attributes: { tone: block.props.tone },
        children: textNodes(block.fields.text),
      }),
    };
    const notes =
      '::note[Ship it]{tone="info"}\n\n::note[x]{tone="loud"}\n\n::note[y]{tone="info" on="z"}\n';
    const options = { now: () => 0, newId: counter(), components: [note], codecs: { note: codec } };
    const editor = editorOf(notes, options);
    expect(state(editor).blocks.map((block) => [block.type, block.props])).toEqual([
      ['note', { tone: 'info' }],
      ['raw', {}],
      ['raw', {}],
    ]);
    editor.dispatch(insertAt(idAt(editor, 0), 0, 'Now: '));
    expect(saved(editor)).toBe(notes.replace('Ship it', 'Now: Ship it'));
  });

  const fails = (): never => {
    throw new Error('component bug');
  };
  const reader: AnyComponent = { ...paragraph, name: 'failing' };
  const readerCodec: AnyCodec = {
    ...codecs.paragraph,
    match: 'leafDirective:failing',
    read: () => ({ props: {}, fields: { text: 'x' } }),
  };
  const reading = (failing: AnyComponent, codec = readerCodec) => ({
    now: () => 0,
    newId: counter(),
    components: [failing],
    codecs: { failing: codec },
  });

  it.each([
    [
      'props schema',
      { ...reader, props: { '~standard': { ...noProps['~standard'], validate: fails } } },
      readerCodec,
    ],
    ['markdown reader', reader, { ...readerCodec, read: fails }],
  ] satisfies [string, AnyComponent, AnyCodec][])(
    'loads a block as raw source when its %s throws',
    (_name, failing, codec) => {
      const page = '# Title\n\n::failing[x]{a="1"}\n\nText\n';
      const editor = editorOf(page, reading(failing, codec));
      expect(state(editor).blocks.map((block) => [block.type, block.fields.text])).toEqual([
        ['heading', 'Title'],
        ['raw', '::failing[x]{a="1"}'],
        ['paragraph', 'Text'],
      ]);
      expect(saved(editor)).toBe(page);
    },
  );

  it('loads a block as raw source when its props schema answers later, and handles it', () => {
    const later = answeringLater();
    const page = '::failing[x]{a="1"}\n\nText\n';
    const failing = { ...reader, props: later.schema };
    const editor = editorOf(page, reading(failing));
    expect(state(editor).blocks.map((block) => block.type)).toEqual(['raw', 'paragraph']);
    expect(saved(editor)).toBe(page);
    expect(later.handled()).toBe(true);
  });

  it('refuses a dispatch whose props schema throws and keeps the doc and history', () => {
    const failing = {
      ...reader,
      props: { '~standard': { ...noProps['~standard'], validate: fails } },
    };
    const editor = editorOf(body, reading(failing));
    const id = idAt(editor, 1);
    editor.dispatch(insertAt(id, 0, 'x'));
    const before = state(editor);
    const typed: Op = { kind: 'setType', blockId: id, type: 'failing', props: {} };
    expect(() => editor.dispatch(insertAt(id, 0, 'y'), typed)).toThrow(
      new RangeError('setType refused: props fail the schema'),
    );
    expect(state(editor)).toEqual(before);
    expect(editor.undo()).toBe(true);
    expect(saved(editor)).toBe(body);
    expect(editor.undo()).toBe(false);
  });

  it('holds only live blocks after 10,000 insert and delete cycles', () => {
    const editor = editorAt('ab\n');
    const id = idAt(editor, 0);
    const sizes = new Set<number>();
    for (let cycle = 0; cycle < 10_000; cycle += 1) {
      const newId = `n${cycle}`;
      editor.dispatch(cut(id, 1, newId));
      sizes.add(editor.blocks.size);
      editor.dispatch({ kind: 'mergeBlocks', blockId: newId });
    }
    expect([...sizes]).toEqual([2]);
    expect([...editor.blocks.keys()]).toEqual([id]);
    expect(editor.store.get(editor.ids)).toEqual([id]);
    expect(saved(editor)).toBe('ab\n');
  });
});

describe('a versioned save', () => {
  const stale: Stored = { ok: false, reason: 'stale' };
  const once = (editor: Editor) =>
    editor.save().then(
      (outcome) => [outcome, editor.store.get(editor.saveState)],
      (error: Error) => [error.message, editor.store.get(editor.saveState)],
    );
  const inTurn = async (editor: Editor) => [await once(editor), await once(editor)];
  const fenced = 'Intro\n\n```\ncode\n';
  const tooLong = { ok: false, reason: 'size', cap: 'text', blockIds: [] };

  it.each([
    [
      'hands a fresh version to the next save',
      [],
      [],
      inTurn,
      [
        [{ ok: true, version: 'v2' }, 'saved'],
        [{ ok: true, version: 'v3' }, 'saved'],
      ],
      ['v1', 'v2'],
    ],
    [
      'keeps the body and the old version once the server calls it stale',
      [],
      [stale, stale],
      inTurn,
      [
        [stale, 'stale'],
        [stale, 'stale'],
      ],
      ['v1', 'v1'],
    ],
    [
      'never calls onSave over 20 000 characters and says why',
      [insertAt('b0', 0, 'x'.repeat(20_000))],
      [],
      async (editor: Editor) => [await once(editor), statusOf(editor)],
      [[tooLong, { refused: tooLong, readOnly: false }], 'Not saved: over 20 000 characters'],
      [],
    ],
    [
      'returns the pending save to a save made meanwhile',
      [],
      [],
      (editor: Editor) => Promise.all([once(editor), once(editor)]),
      [
        [{ ok: true, version: 'v2' }, 'saved'],
        [{ ok: true, version: 'v2' }, 'saved'],
      ],
      ['v1'],
    ],
    [
      'leaves saved once the doc changes, a pending save included',
      [],
      [],
      async (editor: Editor) => {
        const edit = () => editor.command('insertText', { text: 'x' }) && editor.undo();
        const first = await once(editor);
        edit();
        const edited = editor.store.get(editor.saveState);
        const second = once(editor);
        edit();
        return [first, edited, await second];
      },
      [[{ ok: true, version: 'v2' }, 'saved'], 'idle', [{ ok: true, version: 'v3' }, 'idle']],
      ['v1', 'v2'],
    ],
    [
      'fails visibly when onSave throws and lets the next save try again',
      [],
      [new Error('offline')],
      inTurn,
      [
        ['offline', 'failed'],
        [{ ok: true, version: 'v3' }, 'saved'],
      ],
      ['v1', 'v1'],
    ],
  ] satisfies [
    string,
    Op[],
    (Stored | Error)[],
    (editor: Editor) => Promise<unknown[]>,
    unknown[],
    string[],
  ][])('%s', async (_name, edits, replies, run, outcomes, versions) => {
    const sent: [StoredDocument, string][] = [];
    const editor = editorOf(fenced, {
      now: () => 0,
      newId: counter(),
      version: 'v1',
      onSave(doc, version) {
        sent.push([doc, version]);
        const reply = replies.shift() ?? { ok: true, version: `v${sent.length + 1}` };
        if (reply instanceof Error) throw reply;
        return Promise.resolve(reply);
      },
    });
    if (edits.length > 0) editor.dispatch(...edits);
    const before = markdownOf(editor);
    const document = toStored(editor.doc());
    expect(await run(editor)).toEqual(outcomes);
    expect(sent).toEqual(versions.map((version) => [document, version]));
    expect(markdownOf(editor)).toEqual(before);
  });

  it('refuses a save without onSave', async () => {
    await expect(editorAt('Meet\n').save()).rejects.toThrow('the editor has no onSave');
  });
});

describe('undo and redo', () => {
  it('makes consecutive typing in one block one undo step', () => {
    const editor = editorAt('Meet\n');
    const id = idAt(editor, 0);
    for (const [offset, text] of [
      [4, ' '],
      [5, 'a'],
      [6, 't'],
      [7, ' 10:30'],
    ] as const) {
      editor.dispatch(insertAt(id, offset, text));
    }
    expect(saved(editor)).toBe('Meet at 10:30\n');
    expect(editor.undo()).toBe(true);
    expect(saved(editor)).toBe('Meet\n');
    expect(editor.undo()).toBe(false);
    expect(editor.redo()).toBe(true);
    expect(saved(editor)).toBe('Meet at 10:30\n');
    expect(editor.redo()).toBe(false);
  });

  it('makes three characters typed in bold one undo step, and redoes them bold', () => {
    const editor = editorOf('::marked{text="ab"}\n', {
      now: () => 0,
      newId: counter(),
      components: [marked],
      codecs: hostCodecs,
    });
    const bold = [{ type: 'bold', from: 0, to: 1 }] as const;
    for (const [offset, text] of [
      [2, 'x'],
      [3, 'y'],
      [4, 'z'],
    ] as const) {
      editor.dispatch({
        kind: 'insertText',
        blockId: 'b0',
        field: 'text',
        offset,
        text,
        marks: bold,
      });
    }
    const typed = editor.doc().blocks.get('b0');
    expect(typed?.marks).toEqual({ text: [{ type: 'bold', from: 2, to: 5 }] });
    expect(editor.undo()).toBe(true);
    expect(editor.doc().blocks.get('b0')).toEqual({
      ...typed,
      fields: { text: 'ab' },
      marks: undefined,
    });
    expect(editor.undo()).toBe(false);
    expect(editor.redo()).toBe(true);
    expect(editor.doc().blocks.get('b0')).toEqual(typed);
  });

  it('types bold into an empty document with pending bold', () => {
    const editor = editorOf(
      { ids: [], blocks: new Map(), sources: new Map() },
      {
        now: () => 0,
        newId: counter(),
      },
    );
    const marks = [{ type: 'bold', from: 0, to: 2 }] as const;
    expect(editor.command('insertText', { text: 'ab', marks })).toBe(true);
    expect(saved(editor)).toBe('**ab**\n');
  });

  it('starts a new step when typing jumps, changes block or follows another op', () => {
    const editor = editorAt('ab\n\ncd\n');
    const [first, second] = editor.store.get(editor.ids) as [string, string];
    editor.dispatch(insertAt(first, 2, 'x'));
    editor.dispatch(insertAt(first, 0, 'y'));
    editor.dispatch(insertAt(second, 0, 'z'));
    editor.dispatch({ kind: 'deleteText', blockId: second, field: 'text', from: 0, to: 1 });
    editor.dispatch(insertAt(second, 0, 'w'));
    const saves = [saved(editor)];
    while (editor.undo()) saves.push(saved(editor));
    expect(saves).toEqual([
      'yabx\n\nwcd\n',
      'yabx\n\ncd\n',
      'yabx\n\nzcd\n',
      'yabx\n\ncd\n',
      'abx\n\ncd\n',
      'ab\n\ncd\n',
    ]);
  });

  it('does not join typing after an undo to the step before it', () => {
    const editor = editorAt('a\n');
    const id = idAt(editor, 0);
    editor.dispatch(insertAt(id, 1, 'b'));
    editor.dispatch(cut(id, 2, 'n'));
    editor.undo();
    editor.dispatch(insertAt(id, 2, 'c'));
    editor.undo();
    expect(saved(editor)).toBe('ab\n');
    expect(editor.redo()).toBe(true);
    expect(saved(editor)).toBe('abc\n');
  });

  it('drops the redo steps when a new op follows an undo', () => {
    const editor = editorAt('a\n');
    const id = idAt(editor, 0);
    editor.dispatch({ kind: 'setType', blockId: id, type: 'heading', props: { level: 2 } });
    editor.undo();
    editor.dispatch(insertAt(id, 0, 'x'));
    expect(editor.redo()).toBe(false);
    expect(saved(editor)).toBe('xa\n');
  });

  it.each(seeds)('restores exact states over random ops (seed %i)', (seed) => {
    const random = seeded(seed);
    const editor = editorAt(body);
    const states: { ids: readonly string[]; blocks: Block[] }[] = [state(editor)];
    let next = 0;
    for (let step = 0; step < 200; step += 1) {
      const op = randomOp(editor.doc(), random, () => `n${next++}`, kinds, true);
      const expected = apply(editor.doc(), op).doc;
      editor.dispatch(op);
      expect(docProblems(editor.doc()), `seed ${seed} step ${step}`).toEqual([]);
      expect(state(editor), `seed ${seed} step ${step}`).toEqual({
        ids: expected.ids,
        blocks: snapshot(expected),
      });
      states.push(state(editor));
    }
    const final = state(editor);
    const undone = [state(editor)];
    while (editor.undo()) undone.push(state(editor));
    expect(undone.at(-1), `seed ${seed}`).toEqual(states[0]);
    for (const seen of undone) expect(states, `seed ${seed}`).toContainEqual(seen);
    while (editor.redo());
    expect(state(editor), `seed ${seed}`).toEqual(final);
    expect(snapshot(editor.doc())).toEqual(final.blocks);
  });
});

describe('a dispatch of several ops', () => {
  it('plans each op on the ones before it and undoes them as one step', () => {
    const editor = editorAt('ab\n');
    const id = idAt(editor, 0);
    editor.dispatch(cut(id, 1, 'n'), insertAt('n', 0, 'x'), {
      kind: 'setType',
      blockId: id,
      type: 'heading',
      props: { level: 1 },
    });
    expect(saved(editor)).toBe('# a\n\nxb\n');
    editor.dispatch(
      { kind: 'setType', blockId: 'n', type: 'heading', props: { level: 2 } },
      { kind: 'removeBlock', blockId: id },
    );
    expect(saved(editor)).toBe('## xb\n');
    expect(editor.undo()).toBe(true);
    expect(saved(editor)).toBe('# a\n\nxb\n');
    expect(editor.undo()).toBe(true);
    expect(saved(editor)).toBe('ab\n');
    expect(editor.undo()).toBe(false);
    expect(editor.redo() && editor.redo()).toBe(true);
    expect(saved(editor)).toBe('## xb\n');
  });

  it('refuses the whole dispatch when one op is refused', () => {
    const editor = editorAt(body);
    const id = idAt(editor, 1);
    editor.dispatch(insertAt(id, 0, 'x'));
    const before = state(editor);
    expect(() =>
      editor.dispatch(
        insertAt(id, 0, 'y'),
        { kind: 'removeBlock', blockId: id },
        insertAt(id, 0, 'z'),
      ),
    ).toThrow(RangeError);
    expect(() => editor.dispatch()).toThrow(RangeError);
    expect(state(editor)).toEqual(before);
    expect(editor.undo()).toBe(true);
    expect(saved(editor)).toBe(body);
  });

  it('refuses a dispatch that moves a block text between raw source and plain text', () => {
    const editor = editorAt(body);
    const id = idAt(editor, 1);
    editor.dispatch(insertAt(id, 0, 'x'));
    const before = state(editor);
    const text = 'xMeet at 10:30';
    const asRaw = { id, type: 'raw', props: {}, fields: { text } };
    const emptied: Op[] = [
      { kind: 'deleteText', blockId: id, field: 'text', from: 0, to: text.length },
      { kind: 'setType', blockId: id, type: 'raw', props: {} },
    ];
    const crossings: Op[][] = [
      [
        { kind: 'removeBlock', blockId: id },
        { kind: 'insertBlock', block: asRaw, parent: null, index: 1 },
      ],
      [...emptied, insertAt(id, 0, text)],
    ];
    for (const ops of crossings) {
      expect(() => editor.dispatch(...ops)).toThrow(RangeError);
      expect(state(editor)).toEqual(before);
    }
    editor.dispatch(...emptied);
    expect(state(editor).blocks[1]).toEqual({ ...asRaw, fields: { text: '' } });
    expect(editor.undo() && editor.undo()).toBe(true);
    expect(saved(editor)).toBe(body);
    expect(editor.undo()).toBe(false);
  });
});

describe('a command the plan refuses', () => {
  const page = 'Before.\n\n:::callout{tone="info"}\nFirst\n\nSecond\n:::\n\nAfter.\n';
  const host: AnyComponent = {
    ...metric,
    name: 'host',
    commands: {
      insertBreak: () => ({ ops: [] }),
      deleteForward: () => ({
        ops: [{ kind: 'removeBlock', blockId: 'missing' }],
        selection: { kind: 'blocks', ids: ['b0'] },
      }),
    },
  };
  const components = [callout, metric, host];
  const codecs = {
    ...hostCodecs,
    host: { ...hostCodecs.metric, match: 'leafDirective:host' },
  } as const;
  function joined(source: string | Doc, shared = true) {
    const { adapter, sent } = join(room(source, components, undefined, codecs));
    const collab = shared ? adapter : undefined;
    const options = { now: () => 0, newId: counter(), components, codecs, collab };
    const editor = editorOf(source, options);
    return { editor, state: () => [editor.doc(), editor.store.get(editor.selection), sent.length] };
  }

  it.each([false, true])('writes, records and sends nothing (collab %s)', (shared) => {
    const { editor, state } = joined(page, shared);
    const before = state();
    expect(editor.command('deleteForward', {})).toBe(false);
    expect([...state(), editor.undo()]).toEqual([...before, false]);
  });

  const empty: Doc = { ids: [], blocks: new Map(), sources: new Map() };

  it.each<[string, string | Doc, string, ...Parameters<Editor['can']>, boolean]>([
    ['typing', page, 'b0', 'insertText', { text: 'x' }, true],
    ['a caret-only merge', page, 'b4', 'deleteBackward', {}, true],
    ['a handler with no ops', page, 'b0', 'insertBreak', {}, true],
    ['a refused op', page, 'b0', 'deleteForward', {}, false],
    ['an unhandled command', page, 'b0', 'deleteSelection', {}, false],
    ['typing into an empty doc', empty, 'b0', 'insertText', { text: 'x' }, true],
  ])(
    'answers can as command does for %s, changing nothing',
    (_, source, blockId, name, args, can) => {
      const [probed, plain] = [joined(source), joined(source)];
      for (const { editor } of [probed, plain]) {
        editor.store.set(editor.selection, {
          kind: 'text',
          blockId,
          field: 'text',
          from: 0,
          to: 0,
        });
      }
      const before = probed.state();
      expect(probed.editor.can(name, args)).toBe(can);
      expect(probed.state()).toEqual(before);
      expect([probed.editor.command(name, args), plain.editor.command(name, args)]).toEqual([
        can,
        can,
      ]);
      expect(probed.state()).toEqual(plain.state());
    },
  );
});

describe('undo steps over a session', () => {
  it('starts a new step when typing pauses or the clock goes back', () => {
    const clock = { now: 0 };
    const editor = editorAt('a\n', clock);
    const id = idAt(editor, 0);
    editor.dispatch(insertAt(id, 1, 'b'));
    clock.now = 900;
    editor.dispatch(insertAt(id, 2, 'c'));
    clock.now = 1950;
    editor.dispatch(insertAt(id, 3, 'd'));
    clock.now = 0;
    editor.dispatch(insertAt(id, 4, 'e'));
    expect(editor.undo()).toBe(true);
    expect(saved(editor)).toBe('abcd\n');
    expect(editor.undo()).toBe(true);
    expect(saved(editor)).toBe('abc\n');
    expect(editor.undo()).toBe(true);
    expect(saved(editor)).toBe('a\n');
    expect(editor.undo()).toBe(false);
  });

  const typing: [string, [string, number][], string[]][] = [
    [
      'two seconds after its first keystroke',
      [
        ['a', 0],
        ['b', 900],
        ['c', 1800],
        ['d', 2700],
      ],
      ['abc', ''],
    ],
    [
      'at a typed newline',
      [
        ['a', 0],
        ['\n', 100],
        ['b', 200],
      ],
      ['a\n', ''],
    ],
  ];

  it.each(typing)('ends a step %s', (_name, typed, undone) => {
    const clock = { now: 0 };
    const editor = editorAt('', clock);
    const id = idAt(editor, 0);
    let offset = 0;
    for (const [text, at] of typed) {
      clock.now = at;
      editor.dispatch(insertAt(id, offset, text));
      offset += text.length;
    }
    const texts: string[] = [];
    while (editor.undo()) texts.push(state(editor).blocks[0]?.fields.text ?? '');
    expect(texts).toEqual(undone);
  });

  it('keeps each op as dispatched when the caller changes it afterwards', () => {
    const editor = editorAt('a\n');
    const id = idAt(editor, 0);
    let text = 'x';
    const read = {
      kind: 'insertText' as const,
      blockId: id,
      field: 'text',
      offset: 0,
      get text() {
        return text;
      },
    };
    const mutated: Op = insertAt(id, 0, 'y');
    editor.dispatch(read);
    editor.dispatch(mutated);
    text = '<script>';
    Object.assign(mutated, { offset: 9, text: '<script>' });
    expect(saved(editor)).toBe('yxa\n');
    expect(editor.undo() && editor.undo()).toBe(true);
    expect(saved(editor)).toBe('a\n');
    expect(editor.redo() && editor.redo()).toBe(true);
    expect(saved(editor)).toBe('yxa\n');
  });

  it('keeps the last 500 steps', () => {
    const editor = editorAt('a\n');
    const id = idAt(editor, 0);
    for (let step = 0; step < 600; step += 1) {
      editor.dispatch(insertAt(id, 0, 'x'));
    }
    let undone = 0;
    while (editor.undo()) undone += 1;
    expect(undone).toBe(500);
    expect(saved(editor)).toBe(`${'x'.repeat(100)}a\n`);
  });

  it('refuses setting a block to the kind it has and keeps the redo steps', () => {
    const editor = editorAt('a\n');
    const id = idAt(editor, 0);
    editor.dispatch({ kind: 'setType', blockId: id, type: 'heading', props: { level: 2 } });
    editor.undo();
    expect(() =>
      editor.dispatch({ kind: 'setType', blockId: id, type: 'paragraph', props: {} }),
    ).toThrow(RangeError);
    expect(editor.redo()).toBe(true);
    expect(saved(editor)).toBe('## a\n');
  });

  it('gives a block its own atom back when undo or redo brings it back', () => {
    const editor = editorAt('ab\n');
    const id = idAt(editor, 0);
    editor.dispatch(cut(id, 1, 'n'));
    const atom = editor.blocks.get('n');
    editor.dispatch({ kind: 'mergeBlocks', blockId: 'n' });
    expect(editor.blocks.has('n')).toBe(false);
    editor.undo();
    expect(editor.blocks.get('n')).toBe(atom);
    editor.redo();
    editor.undo();
    expect(editor.blocks.get('n')).toBe(atom);
    editor.undo();
    expect(editor.blocks.has('n')).toBe(false);
    editor.redo();
    expect(editor.blocks.get('n')).toBe(atom);
    expect(state(editor).blocks.map((block) => block.fields.text)).toEqual(['a', 'b']);
  });

  it('refuses a malformed op from the wire and keeps undo working', () => {
    const editor = editorAt('Hello world\n');
    const id = idAt(editor, 0);
    const wire = `{"kind":"insertText","blockId":${JSON.stringify(id)},"field":"text","offset":0,"text":123}`;
    expect(() => editor.dispatch(JSON.parse(wire))).toThrow(RangeError);
    editor.dispatch(insertAt(id, 0, 'x'));
    expect(editor.undo()).toBe(true);
    expect(saved(editor)).toBe('Hello world\n');
    expect(editor.undo()).toBe(false);
  });

  it('joins typing into a step that keeps only the op fields', () => {
    const first = JSON.parse(
      '{"kind":"insertText","blockId":"a","field":"text","offset":0,"text":"x","extra":1}',
    );
    const deleted = (from: number, to: number): Op => ({
      kind: 'deleteText',
      blockId: 'a',
      field: 'text',
      from,
      to,
    });
    const at = (offset: number): Selection => ({
      kind: 'text',
      blockId: 'a',
      field: 'text',
      from: offset,
      to: offset,
    });
    const once = record(
      emptyHistory,
      { ops: [first], inverses: [deleted(0, 1)], before: at(0), after: at(1) },
      0,
    );
    const joined = record(
      once,
      { ops: [insertAt('a', 1, 'y')], inverses: [deleted(1, 2)], before: at(1), after: at(2) },
      10,
    );
    const undone = undo(joined);
    expect(undone?.ops).toEqual([deleted(0, 2)]);
    expect(undone && redo(undone.history)?.ops).toEqual([insertAt('a', 0, 'xy')]);
  });
});
