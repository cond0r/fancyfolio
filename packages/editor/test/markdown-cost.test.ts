import type { Root } from 'mdast';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { list } from '../src/core/list.ts';
import { docOf } from '../src/core/model.ts';
import { apply } from '../src/core/ops.ts';
import { registryOf } from '../src/core/registry.ts';
import { fromMarkdown, toMarkdown } from '../src/markdown/markdown.ts';
import { counter } from './generate.ts';

const calls = vi.hoisted(() => ({ parse: 0, stringify: 0 }));

vi.mock('../src/dialect.ts', async (importOriginal) => {
  const dialect = await importOriginal<typeof import('../src/dialect.ts')>();
  return {
    ...dialect,
    parseMarkdown(markdown: string) {
      calls.parse += 1;
      return dialect.parseMarkdown(markdown);
    },
    stringifyMarkdown(tree: Root) {
      calls.stringify += 1;
      return dialect.stringifyMarkdown(tree);
    },
  };
});

const body = `${Array.from({ length: 200 }, (_, i) => `Paragraph ${i}\n\n## Heading ${i}`).join('\n\n')}\n`;

describe('the cost of a save', () => {
  beforeEach(() => {
    calls.parse = 0;
    calls.stringify = 0;
  });

  it('writes an unedited body back without serializing or parsing it again', () => {
    const doc = fromMarkdown(body, { newId: counter() });
    calls.parse = 0;
    expect(toMarkdown(doc)).toEqual({ ok: true, markdown: body });
    expect(toMarkdown(doc)).toEqual({ ok: true, markdown: body });
    expect(calls).toEqual({ parse: 0, stringify: 0 });
  });

  it('serializes only the edited block and parses the body once per save', () => {
    const doc = fromMarkdown(body, { newId: counter() });
    const id = doc.ids[3] as string;
    const edited = apply(doc, {
      kind: 'insertText',
      blockId: id,
      field: 'text',
      offset: 0,
      text: 'x',
    }).doc;
    calls.parse = 0;
    expect(toMarkdown(edited)).toEqual({
      ok: true,
      markdown: body.replace('## Heading 1', '## xHeading 1'),
    });
    expect(calls).toEqual({ parse: 2, stringify: 1 });
    toMarkdown(edited);
    expect(calls).toEqual({ parse: 3, stringify: 1 });
  });

  it('grows no faster saving an edited list of one-letter items than paragraphs', () => {
    const registry = registryOf([list]);
    const callsFor = (line: string, length: number) => {
      const blocks = Math.floor(length / line.length);
      const doc = fromMarkdown(line.repeat(blocks), { newId: counter(), registry });
      expect(doc.ids).toHaveLength(blocks);
      const blockId = doc.ids[1] as string;
      const op = { kind: 'insertText', blockId, field: 'text', offset: 0, text: 'x' } as const;
      const edited = apply(doc, op, registry).doc;
      calls.parse = 0;
      calls.stringify = 0;
      expect(toMarkdown(edited, { registry }).ok).toBe(true);
      return calls.parse + calls.stringify;
    };
    const growth = (line: string) => callsFor(line, 20_000) - callsFor(line, 10_000);
    expect(growth('- a\n')).toBeLessThanOrEqual(growth('a\n\n'));
  });

  it('parses an edited body at most twice however many raw blocks are left open', () => {
    const open = Array.from(
      { length: 400 },
      (_, i) => ({ id: `r${i}`, type: 'raw', props: {}, fields: { text: '```\nx' } }) as const,
    );
    const doc = docOf([
      ...open,
      { id: 'p', type: 'paragraph', props: {}, fields: { text: 'typed' } },
    ]);
    calls.parse = 0;
    const result = toMarkdown(doc);
    expect(calls.parse).toBeLessThanOrEqual(2);
    expect(result.ok).toBe(false);
  });
});
