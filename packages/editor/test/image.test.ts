import { describe, expect, it, vi } from 'vitest';
import { image } from '../src/core/image.ts';
import { registryOf } from '../src/core/registry.ts';
import { createEditor } from '../src/core/store.ts';
import type { Block, Doc, Op, RemoteOp } from '../src/core/types.ts';
import { imagePicks } from '../src/dom/image.ts';
import { fromMarkdown, toMarkdown } from '../src/markdown/markdown.ts';
import { callout, counter, hostCodecs, seeded, seeds } from './generate.ts';

const shot = '/uploads/shot.png';
const components = [image({ safeSrc: (src) => /^\/uploads\/[\w-]+\.png$/.test(src) }), callout];
const registry = registryOf(components);

function shape(doc: Doc) {
  const of = (id: string): object => {
    const { id: _id, slots, ...rest } = doc.blocks.get(id) as Block;
    return slots === undefined ? rest : { ...rest, body: slots.body?.map(of) };
  };
  return doc.ids.map(of);
}

function saved(doc: Doc): string {
  const result = toMarkdown(doc, { registry, codecs: hostCodecs });
  if (!result.ok) throw new Error(`save refused: ${JSON.stringify(result)}`);
  return result.markdown;
}

const pictured = (src: string, caption: string, alt: string) => ({
  type: 'image',
  props: { src },
  fields: { caption, alt },
});

describe('an image in markdown', () => {
  it.each<[string, string, readonly object[]]>([
    ['captioned', `![Alt](${shot} "Cap")\n`, [pictured(shot, 'Cap', 'Alt')]],
    ['bare', `![](${shot})\n`, [pictured(shot, '', '')]],
    ['unsourced and captioned', '![Alt](<> "Cap")\n', [pictured('', 'Cap', 'Alt')]],
    ['unsourced', '![Alt]()\n', [pictured('', '', 'Alt')]],
    [
      'in a callout',
      `:::callout{tone="info"}\n![Alt](${shot})\n:::\n`,
      [{ type: 'callout', props: { tone: 'info' }, fields: {}, body: [pictured(shot, '', 'Alt')] }],
    ],
  ])('%s loads as a block, saves unchanged and rewritten reloads equal', (_, body, blocks) => {
    const doc = fromMarkdown(body, { newId: counter(), registry, codecs: hostCodecs });
    expect(shape(doc)).toEqual(blocks);
    expect(saved(doc)).toBe(body);
    const canonical = saved({ ...doc, sources: new Map() });
    expect(canonical).toBe(body);
    expect(
      shape(fromMarkdown(canonical, { newId: counter(), registry, codecs: hostCodecs })),
    ).toEqual(blocks);
  });

  it.each(seeds)('with any alt and caption reloads equal (seed %i)', (seed) => {
    const random = seeded(seed);
    const pieces = ['a', ' ', '[', ']', '(', ')', '"', "'", '\\', '*', '_', '!', '<', '&amp;', '#'];
    const more = [...pieces, ':::', '\n', '`', '- ', '1. ', '> ', '|', '~'];
    const text = () => Array.from({ length: random.int(7) }, () => random.pick(more)).join('');
    for (let round = 0; round < 20; round += 1) {
      const block = { id: 'b0', ...pictured(random.pick(['', shot]), text(), text()) };
      const doc = { ids: ['b0'], blocks: new Map([['b0', block]]), sources: new Map() };
      const empty =
        block.props.src === '' && block.fields.caption === '' && block.fields.alt === '';
      const markdown = saved(doc);
      const reloaded = empty
        ? markdown
        : shape(fromMarkdown(markdown, { newId: counter(), registry, codecs: hostCodecs }));
      expect(reloaded, markdown).toEqual(empty ? '' : shape(doc));
    }
  });

  it('writes nothing with no source and empty fields', () => {
    const doc = fromMarkdown('Before\n\n![Alt]()\n\nAfter\n', {
      newId: counter(),
      registry,
      codecs: hostCodecs,
    });
    const emptied = new Map(doc.blocks).set('b1', { id: 'b1', ...pictured('', '', '') });
    expect(saved({ ...doc, blocks: emptied })).toBe('Before\n\nAfter\n');
  });

  it.each<[string, string, typeof registry?]>([
    ['a javascript: source', '![x](javascript:alert(1))\n'],
    ['a data: source', '![x](data:image/png;base64,AAAA)\n'],
    ['an http: source', '![x](http://example.com/a.png)\n'],
    ['a source on another host', '![x](https://evil.example/uploads/a.png)\n'],
    ['an entity-encoded source', '![x](jav&#x61;script:alert(1))\n'],
    ['an image with no safeSrc', `![x](${shot})\n`, registryOf([image({})])],
    ['text beside it', `See ![x](${shot})\n`],
    ['a reference image', `![x][shot]\n\n[shot]: ${shot}\n`],
    ['a linked image', `[![x](${shot})](https://example.com)\n`],
  ])('loads %s as raw source and saves it verbatim', (_, body, reading = registry) => {
    const doc = fromMarkdown(body, { newId: counter(), registry: reading, codecs: hostCodecs });
    expect(new Set(doc.ids.map((id) => doc.blocks.get(id)?.type))).toEqual(new Set(['raw']));
    expect(toMarkdown(doc, { registry: reading, codecs: hostCodecs })).toEqual({
      ok: true,
      markdown: body,
    });
  });
});

describe('an unsafe image source', () => {
  it.each([
    'javascript:alert(1)',
    'data:image/png;base64,AAAA',
    'http://example.com/a.png',
    'https://evil.example/a.png',
    '//evil.example/uploads/a.png',
  ])('%s is refused in setProps, insertBlock and setType, locally and remotely', (src) => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const ops: RemoteOp[] = [
      { kind: 'setProps', blockId: 'b0', props: { src } },
      {
        kind: 'insertBlock',
        block: { id: 'n', ...pictured(src, '', '') },
        parent: null,
        index: 1,
      },
      { kind: 'setType', blockId: 'b0', type: 'image', props: { src } },
    ];
    let remote: (ops: readonly RemoteOp[]) => void = () => undefined;
    const collab = {
      send: () => undefined,
      onRemote(apply: typeof remote) {
        remote = apply;
        return () => undefined;
      },
      undo: () => false,
      redo: () => false,
    };
    const body = `![Alt](${shot})\n`;
    const local = createEditor(body, {
      now: () => 0,
      newId: counter(),
      components,
      codecs: hostCodecs,
    });
    const joined = createEditor(body, {
      now: () => 0,
      newId: counter(),
      components,
      codecs: hostCodecs,
      collab,
    });
    for (const op of ops) {
      expect(() => local.dispatch(op)).toThrow('props fail the schema');
      remote([op]);
    }
    for (const editor of [local, joined]) expect(saved(editor.doc())).toBe(body);
    expect(errors).toHaveBeenCalledTimes(ops.length);
    errors.mockRestore();
  });
});

function picking(body: string) {
  const editor = createEditor(body, {
    now: () => 0,
    newId: counter(),
    components,
    codecs: hostCodecs,
  });
  const settle: ((src: string | undefined | Promise<never>) => void)[] = [];
  const pick = imagePicks(editor, () => new Promise((resolve) => settle.push(resolve)));
  return { editor, settle, pick: (blockId: string) => pick(blockId, file) };
}

const file = new File(['x'], 'shot.png', { type: 'image/png' });
const caption = { kind: 'text', blockId: 'b0', field: 'caption', from: 0, to: 0 } as const;

describe('an upload in flight', () => {
  it('applies only the latest pick, as its own undo step, keeping typed fields', async () => {
    const { editor, settle, pick } = picking('![]()\n\nAfter\n');
    const [first, second] = [pick('b0'), pick('b0')];
    editor.store.set(editor.selection, caption);
    expect(editor.command('insertText', { text: 'Typed' })).toBe(true);
    expect(saved(editor.doc())).toBe('![](<> "Typed")\n\nAfter\n');
    settle[0]?.('/uploads/first.png');
    expect(await first).toBe('dropped');
    settle[1]?.('/uploads/second.png');
    expect(await second).toBe('applied');
    expect(saved(editor.doc())).toBe('![](/uploads/second.png "Typed")\n\nAfter\n');
    expect(editor.undo()).toBe(true);
    expect(saved(editor.doc())).toBe('![](<> "Typed")\n\nAfter\n');
  });

  it.each<[string, Op, string]>([
    ['its block is deleted', { kind: 'removeBlock', blockId: 'b0' }, 'After\n'],
    [
      'another source',
      { kind: 'setProps', blockId: 'b0', props: { src: shot } },
      `![](${shot})\n\nAfter\n`,
    ],
  ])('applies nowhere after %s', async (_, op, after) => {
    const { editor, settle, pick } = picking('![]()\n\nAfter\n');
    const picked = pick('b0');
    editor.dispatch(op);
    settle[0]?.('/uploads/late.png');
    expect(await picked).toBe('dropped');
    expect(saved(editor.doc())).toBe(after);
  });

  it.each<[string, () => string | undefined | Promise<never>]>([
    ['a rejection', () => Promise.reject(new Error('offline'))],
    ['no source', () => undefined],
    ['an unsafe source', () => 'javascript:alert(1)'],
  ])('fails on %s and stays pickable', async (_, result) => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { editor, settle, pick } = picking('![Alt]()\n');
    const failed = pick('b0');
    settle[0]?.(result());
    expect(await failed).toBe('failed');
    expect(saved(editor.doc())).toBe('![Alt]()\n');
    const retried = pick('b0');
    settle[1]?.(shot);
    expect(await retried).toBe('applied');
    expect(saved(editor.doc())).toBe(`![Alt](${shot})\n`);
    errors.mockRestore();
  });
});
