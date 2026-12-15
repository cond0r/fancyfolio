import { describe, expect, it } from 'vitest';
import { code } from '../src/core/code.ts';
import { list } from '../src/core/list.ts';
import { docOf } from '../src/core/model.ts';
import { apply } from '../src/core/ops.ts';
import { registryOf } from '../src/core/registry.ts';
import type { Block, BlockId, Doc, ListProps, Mark, Op, Parent } from '../src/core/types.ts';
import { fromMarkdown, toMarkdown } from '../src/markdown/markdown.ts';
import { editorOf } from './editor.ts';
import {
  callout,
  counter,
  eachSeed,
  hostCodecs,
  type Random,
  randomMarks,
  randomText,
  safeHref,
  seeded,
} from './generate.ts';

const components = [list, code, callout];
const registry = registryOf(components, safeHref);

const item = (text: string, depth = 0, ordered = false, marks?: readonly Mark[]) => ({
  type: 'listItem',
  props: { ordered, depth },
  fields: { text },
  ...(marks && { marks: { text: marks } }),
});
const numbered = (text: string, depth = 0) => item(text, depth, true);

function shapeOf(doc: Doc, ids: readonly BlockId[] = doc.ids): object[] {
  return ids.map((id) => {
    const { id: _id, slots, ...rest } = doc.blocks.get(id) as Block;
    return slots === undefined ? rest : { ...rest, body: shapeOf(doc, slots.body ?? []) };
  });
}

function saved(doc: Doc): string {
  const result = toMarkdown(doc, { registry, codecs: hostCodecs });
  if (!result.ok) throw new Error(`save refused: ${JSON.stringify(result)}`);
  return result.markdown;
}

const loaded = (markdown: string) =>
  fromMarkdown(markdown, { newId: counter(), registry, codecs: hostCodecs });

describe('lists in markdown', () => {
  it.each<[string, string, readonly object[], string?]>([
    [
      'tight lists to depth 5 with both kinds under one item',
      '- a\n  - b\n    1. c\n       - d\n         - e\n           - f\n  1. g\n',
      [
        item('a'),
        item('b', 1),
        numbered('c', 2),
        item('d', 3),
        item('e', 4),
        item('f', 5),
        numbered('g', 1),
      ],
    ],
    [
      'marked text',
      '1. **Fast** [docs](https://a.test)\n',
      [
        item('Fast docs', 0, true, [
          { type: 'bold', from: 0, to: 4 },
          { type: 'link', from: 5, to: 9, href: 'https://a.test' },
        ]),
      ],
    ],
    ['empty items with and without sublists', '-\n  - x\n-\n', [item(''), item('x', 1), item('')]],
    ['two adjacent lists of one kind', '- a\n* b\n', [item('a'), item('b')], '- a\n- b\n'],
    ['a bullet list then a numbered one', '- a\n\n1. b\n', [item('a'), numbered('b')]],
    [
      'lists in a callout',
      ':::callout{tone="info"}\n- a\n  1. b\n-\n:::\n',
      [
        {
          type: 'callout',
          props: { tone: 'info' },
          fields: {},
          body: [item('a'), numbered('b', 1), item('')],
        },
      ],
    ],
  ])(
    'loads %s as one block per item, saves it unchanged and rewritten reloads equal',
    (_, body, blocks, rewritten = body) => {
      const doc = loaded(body);
      expect(shapeOf(doc)).toEqual(blocks);
      expect(saved(doc)).toBe(body);
      const canonical = saved({ ...doc, sources: new Map() });
      expect(canonical).toBe(rewritten);
      expect(shapeOf(loaded(canonical))).toEqual(blocks);
    },
  );

  it.each([
    ['a loose list', '- a\n\n- b\n'],
    ['a task item', '- [ ] a\n'],
    ['an ordered list starting at 2', '2. a\n'],
    ['a sublist starting at 2', '-\n  2. b\n'],
    ['an item holding code', '- a\n  ```\n  x\n  ```\n'],
    ['an item holding a heading', '- # a\n'],
    ['an item holding two paragraphs', '- a\n\n  b\n'],
    [
      'a list six levels deep',
      '- a\n  - b\n    - c\n      - d\n        - e\n          - f\n            - g\n',
    ],
  ])('loads %s as raw source and saves it verbatim', (_, body) => {
    const doc = loaded(body);
    expect(shapeOf(doc)).toEqual([{ type: 'raw', props: {}, fields: { text: body.slice(0, -1) } }]);
    expect(saved(doc)).toBe(body);
  });

  it.each([
    [
      'a numbered run after a raw numbered list',
      '1. Install\n   ```sh\n   npm i\n   ```\n\nThen\n\n1. Run\n',
      '1. Install\n   ```sh\n   npm i\n   ```\n\n1) Run\n',
    ],
    [
      'a bullet run between raw lists using - and *',
      '- a\n\n  b\n\nThen\n\n- c\n\nThen\n\n* d\n\n  e\n',
      '- a\n\n  b\n\n+ c\n\n* d\n\n  e\n',
    ],
    ['indented code after a run', '- a\n\nThen\n\n    code\n', '- a\n\n```\ncode\n```\n'],
  ])('keeps %s apart once the paragraphs between are deleted', (_, body, expected) => {
    let doc = loaded(body);
    for (const id of doc.ids.filter((each) => doc.blocks.get(each)?.fields.text === 'Then')) {
      doc = apply(doc, { kind: 'removeBlock', blockId: id }, registry).doc;
    }
    const markdown = saved(doc);
    expect(markdown).toBe(expected);
    expect(shapeOf(loaded(markdown))).toEqual(shapeOf(doc));
  });
});

describe('the stored depth', () => {
  it.each<[string, Op, readonly BlockId[], readonly number[]]>([
    ['removing an item', { kind: 'removeBlock', blockId: 'b1' }, ['b0', 'b2', 'b3'], [0, 1, 0]],
    [
      'moving the first item away',
      { kind: 'moveBlock', blockId: 'b0', parent: null, index: 3 },
      ['b1', 'b2', 'b3', 'b0'],
      [0, 1, 0, 0],
    ],
    [
      'outdenting an item',
      { kind: 'setProps', blockId: 'b1', props: { ordered: false, depth: 0 } },
      ['b0', 'b1', 'b2', 'b3'],
      [0, 0, 1, 0],
    ],
  ])('clamps the items after on %s in the same step', (_, op, ids, depths) => {
    const editor = editorOf('- a\n  - b\n    - c\n- d\n', {
      now: () => 0,
      newId: counter(),
      components,
      codecs: hostCodecs,
    });
    const before = editor.doc();
    editor.dispatch(op);
    const depthsOf = (doc: Doc) =>
      doc.ids.map((id) => Reflect.get(Object(doc.blocks.get(id)?.props), 'depth'));
    expect(editor.doc().ids).toEqual(ids);
    expect(depthsOf(editor.doc())).toEqual(depths);
    expect(editor.undo()).toBe(true);
    expect(editor.doc().ids).toEqual(before.ids);
    expect(depthsOf(editor.doc())).toEqual([0, 1, 2, 0]);
  });

  it.each([
    [
      'a state that skips a level, as a remote peer may send it, at its effective depth',
      [item('a'), item('b'), item('c', 2)],
      '- a\n- b\n  - c\n',
      [item('a'), item('b'), item('c', 1)],
    ],
    [
      'an empty item nested under a line of text at the depth and kind of the item before it',
      [item('a'), numbered('', 1), item('c', 2)],
      '- a\n-\n  - c\n',
      [item('a'), item(''), item('c', 1)],
    ],
  ])('writes %s', (_, items, markdown, reloaded) => {
    const doc = docOf(items.map((each, index) => ({ id: `i${index}`, ...each })));
    expect(saved(doc)).toBe(markdown);
    expect(shapeOf(loaded(markdown))).toEqual(reloaded);
  });
});

const neighbours = ['- a\n\n  b', '* [ ] task', '+ a\n\n+ b', '2. a', '1. a\n\n1. b', '    code'];
const slotNeighbours = ['    code', 'q'];
const runs = ['- a\n  - b', '* a\n  1. b', '1. a\n   1. b', '1. a'];

function randomBody(random: Random, slotted: boolean): string {
  const parts: string[] = [];
  for (let count = 1 + random.int(3); count > 0; count -= 1) {
    parts.push(random.pick(slotted ? slotNeighbours : neighbours), random.pick(runs));
  }
  const body = parts.join('\n\np\n\n');
  return slotted ? `:::callout{tone="info"}\n${body}\n:::\n` : `${body}\n`;
}

function randomStep(
  doc: Doc,
  random: Random,
  newId: () => BlockId,
  parent: Parent,
): Op | undefined {
  const ids = parent === null ? doc.ids : (doc.blocks.get(parent.blockId)?.slots?.body ?? []);
  const of = (type: string, text?: string) =>
    ids.filter((id) => {
      const block = doc.blocks.get(id);
      return block?.type === type && (text === undefined || block.fields.text === text);
    });
  const ordered = random.int(2) === 0;
  const depth = random.int(6);
  switch (random.int(3)) {
    case 0: {
      const text = randomText(random);
      const marks = randomMarks(random, text);
      const block = {
        id: newId(),
        ...item(text, depth, ordered, marks.length > 0 ? marks : undefined),
      };
      return { kind: 'insertBlock', block, parent, index: random.int(ids.length + 1) };
    }
    case 1: {
      const blockId = random.pick(of('listItem'));
      const props = doc.blocks.get(blockId)?.props as ListProps | undefined;
      if (props === undefined || (props.ordered === ordered && props.depth === depth))
        return undefined;
      return { kind: 'setProps', blockId, props: { ordered, depth } };
    }
    default: {
      const separators = of('paragraph', 'p');
      if (separators.length === 0) return undefined;
      const blockId = random.pick(separators);
      return random.int(2) === 0
        ? { kind: 'removeBlock', blockId }
        : { kind: 'deleteText', blockId, field: 'text', from: 0, to: 1 };
    }
  }
}

function atEffectiveDepths(doc: Doc, ids: readonly BlockId[]): object[] {
  let depth = -1;
  return ids.flatMap((id) => {
    const { id: _id, slots, ...block } = doc.blocks.get(id) as Block;
    if (block.type === 'listItem') {
      const props = block.props as ListProps;
      depth = Math.min(props.depth, depth + 1);
      return [{ ...block, props: { ...props, depth } }];
    }
    depth = -1;
    if (block.type === 'paragraph' && block.fields.text === '') return [];
    return [
      slots === undefined ? block : { ...block, body: atEffectiveDepths(doc, slots.body ?? []) },
    ];
  });
}

describe('random runs next to raw lists and indented code', () => {
  it('save, reload at their effective depths and invert every op', () =>
    eachSeed((seed) => {
      const random = seeded(seed);
      let next = 0;
      for (let round = 0; round < 10; round += 1) {
        const slotted = random.int(2) === 0;
        const body = randomBody(random, slotted);
        let doc = loaded(body);
        const parent: Parent = slotted ? { blockId: doc.ids[0] as string, slot: 'body' } : null;
        for (let steps = 2 + random.int(8); steps > 0; steps -= 1) {
          const op = randomStep(doc, random, () => `n${next++}`, parent);
          if (op === undefined) continue;
          const where = `round ${round} ${JSON.stringify(body)} ${JSON.stringify(op)}`;
          const { doc: after, inverse } = apply(doc, op, registry);
          const back = apply(after, inverse, registry).doc;
          expect(back.ids, where).toEqual(doc.ids);
          expect(back.blocks, where).toEqual(doc.blocks);
          doc = after;
        }
        const result = toMarkdown(doc, { registry, codecs: hostCodecs });
        const where = `round ${round} ${JSON.stringify(body)} ${JSON.stringify(shapeOf(doc))}`;
        expect(result.ok, `${where} ${JSON.stringify(result)}`).toBe(true);
        if (!result.ok) continue;
        expect(shapeOf(loaded(result.markdown)), where).toEqual(atEffectiveDepths(doc, doc.ids));
      }
    }));
});
