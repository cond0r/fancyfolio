import { describe, expect, it } from 'vitest';
import { code } from '../src/core/code.ts';
import { divider } from '../src/core/divider.ts';
import { quote } from '../src/core/quote.ts';
import { registryOf } from '../src/core/registry.ts';
import { createEditor } from '../src/core/store.ts';
import type { Block, Doc, Editor, Selection, TextSelection } from '../src/core/types.ts';
import { fromMarkdown, toMarkdown } from '../src/markdown/markdown.ts';
import { join, room } from './collab.ts';
import { callout, counter, hostCodecs } from './generate.ts';

const components = [code, quote, divider, callout];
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

function editorAt(markdown: string): Editor {
  return createEditor(markdown, { now: () => 0, newId: counter(), components, codecs: hostCodecs });
}

const caret = (blockId: string, offset: number, field = 'text'): TextSelection => ({
  kind: 'text',
  blockId,
  field,
  from: offset,
  to: offset,
});
const codeOf = (language: string, text: string) => ({
  type: 'code',
  props: {},
  fields: { language, text },
});
const para = (text: string) => ({ type: 'paragraph', props: {}, fields: { text } });
const quoted = (...body: object[]) => ({ type: 'quote', props: {}, fields: {}, body });
const rule = { type: 'divider', props: {}, fields: {} };
const hostile = '````ts\n```\n:::callout{tone="info"}\n<script>alert(1)</script>\n::metric\n````\n';

describe('code, quote and divider in markdown', () => {
  it.each<[string, string, readonly object[], string?]>([
    ['code holding fences, directives and markup', hostile, [codeOf('ts', hostile.slice(7, -6))]],
    ['an indented code block', '    indented\n', [codeOf('', 'indented')], '```\nindented\n```\n'],
    ['a two-paragraph quote', '> One\n>\n> Two\n', [quoted(para('One'), para('Two'))]],
    ['an empty quote', '>\n', [quoted(para(''))]],
    ['a quote holding code', '> ```\n> :::x\n> ```\n', [quoted(codeOf('', ':::x'))]],
    ['a dash rule', '---\n', [rule]],
    ['a star rule', '***\n', [rule], '---\n'],
  ])(
    'loads %s as blocks, saves it unchanged and rewritten reloads equal',
    (_, body, blocks, rewritten = body) => {
      const doc = fromMarkdown(body, { newId: counter(), registry, codecs: hostCodecs });
      expect(shape(doc)).toEqual(blocks);
      expect(saved(doc)).toBe(body);
      const canonical = saved({ ...doc, sources: new Map() });
      expect(canonical).toBe(rewritten);
      expect(
        shape(fromMarkdown(canonical, { newId: counter(), registry, codecs: hostCodecs })),
      ).toEqual(blocks);
    },
  );

  it.each([
    ['code with meta', '```ts {1}\nx\n```\n'],
    ['code with a language outside the allowed characters', '```ts$\nx\n```\n'],
    ['code with a language over 32 characters', `\`\`\`${'a'.repeat(33)}\nx\n\`\`\`\n`],
    ['a quote in a callout', ':::callout{tone="info"}\n> x\n:::\n'],
    ['a callout in a quote', '> :::callout{tone="info"}\n> x\n> :::\n'],
  ])('loads %s as raw source and saves it verbatim', (_, body) => {
    const doc = fromMarkdown(body, { newId: counter(), registry, codecs: hostCodecs });
    expect(shape(doc)).toEqual([{ type: 'raw', props: {}, fields: { text: body.slice(0, -1) } }]);
    expect(saved(doc)).toBe(body);
  });
});

describe('the code language', () => {
  it.each([' ', '`', 'a b'])('refuses %j typed into the language', (text) => {
    const editor = editorAt('```ts\nx\n```\n');
    editor.store.set(editor.selection, caret('b0', 2, 'language'));
    expect(editor.command('insertText', { text })).toBe(false);
    expect(editor.command('insertText', { text: '+x' })).toBe(true);
    expect(editor.doc().blocks.get('b0')?.fields.language).toBe('ts+x');
  });

  it('drops the characters a remote peer sends that break it, and peers stay equal', () => {
    const shared = room('```ts\nx\n```\n', components);
    const peers = [0, 1, 2].map((client) => {
      const { adapter, deliver } = join(shared);
      const options = {
        now: () => 0,
        newId: counter(`p${client}-`),
        components,
        codecs: hostCodecs,
        collab: adapter,
      };
      return { adapter, deliver, editor: createEditor(shared.replica().doc, options) };
    });
    peers[2]?.adapter.send([
      { kind: 'insertText', blockId: 'b0', field: 'language', offset: 2, text: ' j`s' },
      { kind: 'insertBlock', block: { id: 'n', ...codeOf('a b`c', 'x') }, parent: null, index: 1 },
    ]);
    for (let moved = 1; moved > 0; ) moved = peers.reduce((sum, peer) => sum + peer.deliver(), 0);
    for (const { editor } of peers.slice(0, 2)) {
      expect(saved(editor.doc())).toBe('```tsjs\nx\n```\n\n```abc\nx\n```\n');
      expect(editor.doc().blocks).toEqual(shared.doc().blocks);
    }
  });
});

describe('Enter', () => {
  it.each<[string, string, Selection, string, Selection]>([
    [
      'inserts a line break in code in place of the selection',
      '```\nab\n```\n',
      { ...caret('b0', 1), to: 2 },
      '```\na\n\n```\n',
      caret('b0', 2),
    ],
    [
      'moves from the code language to the code',
      '```ts\nab\n```\n',
      caret('b0', 1, 'language'),
      '```ts\nab\n```\n',
      caret('b0', 0),
    ],
    [
      'drops an empty last code line and adds a paragraph below',
      '```\na\n\n```\n\nAfter.\n',
      caret('b0', 2),
      '```\na\n```\n\nAfter.\n',
      caret('b2', 0),
    ],
  ])('%s, one undo back', (_, body, at, after, moved) => {
    const editor = editorAt(body);
    editor.store.set(editor.selection, at);
    expect(editor.command('insertBreak', {})).toBe(true);
    expect(saved(editor.doc())).toBe(after);
    expect(editor.store.get(editor.selection)).toEqual(moved);
    expect(editor.undo()).toBe(after !== body);
    expect(saved(editor.doc())).toBe(body);
  });

  it('leaves a quote from its empty last paragraph', () => {
    const editor = editorAt('> One\n\nAfter.\n');
    editor.store.set(editor.selection, caret('b1', 3));
    expect(editor.command('insertBreak', {})).toBe(true);
    expect(editor.command('insertBreak', {})).toBe(true);
    expect(editor.store.get(editor.selection)).toEqual(caret('b4', 0));
    expect(editor.command('insertText', { text: 'Out' })).toBe(true);
    expect(saved(editor.doc())).toBe('> One\n\nOut\n\nAfter.\n');
  });
});

describe('a divider', () => {
  const divide = { blockId: 'b0', type: 'divider', props: {} };
  it.each<[string, string, (editor: Editor) => boolean, string, Selection]>([
    [
      'after the last block',
      'A.\n',
      (e) => e.command('insertBlockAfter', divide),
      'A.\n\n---\n',
      caret('b2', 0),
    ],
    [
      'before a block',
      'A.\n\nB.\n',
      (e) => e.command('insertBlockAfter', divide),
      'A.\n\n---\n\nB.\n',
      caret('b1', 0),
    ],
    [
      'turned into from the last block',
      'A.\n\n/\n',
      (e) => e.command('turnInto', { ...divide, blockId: 'b1', replace: true }),
      'A.\n\n---\n',
      caret('b2', 0),
    ],
  ])('inserted %s puts the caret in the block after it', (_, body, insert, after, moved) => {
    const editor = editorAt(body);
    expect(insert(editor)).toBe(true);
    expect(saved(editor.doc())).toBe(after);
    expect(editor.store.get(editor.selection)).toEqual(moved);
  });

  it('is selected by Backspace at the start of the next block and removed by a second', () => {
    const body = 'A.\n\n---\n\nB.\n';
    const editor = editorAt(body);
    editor.store.set(editor.selection, caret('b2', 0));
    expect(editor.command('deleteBackward', {})).toBe(true);
    expect(editor.store.get(editor.selection)).toEqual({ kind: 'blocks', ids: ['b1'] });
    expect(editor.command('deleteBackward', {})).toBe(true);
    expect(saved(editor.doc())).toBe('A.\n\nB.\n');
    expect(editor.undo()).toBe(true);
    expect(saved(editor.doc())).toBe(body);
  });
});
