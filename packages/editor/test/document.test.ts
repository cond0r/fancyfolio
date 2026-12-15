/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import { fromStored, registryOf, toStored } from '../src/core/document.ts';
import { docOf } from '../src/core/model.ts';
import { apply } from '../src/core/ops.ts';
import { portfolio } from '../src/portfolio.ts';
import format1 from './fixtures/format-1.json' with { type: 'json' };
import { counter, eachSeed, marked, markedKinds, randomOp, safeHref, seeded } from './generate.ts';

const tenant = 'https://blob.example.test/tenants/t1/';
const components = portfolio({ safeSrc: (src) => src.startsWith(tenant) });
const registry = registryOf([...components, marked], safeHref);
const empty = { id: 'b0', type: 'paragraph', props: {}, fields: { text: '' } };
const kept = { id: 'kept', type: 'paragraph', props: {}, fields: { text: 'Kept' } };
const paragraph = (text: string, marks?: object) => ({
  id: 'bad',
  type: 'paragraph',
  props: {},
  fields: { text },
  ...(marks && { marks: { text: [marks] } }),
});
const body = (...blocks: object[]) => ({ format: 1, blocks: [kept, ...blocks] });

function capped(blocks: number, marks: number) {
  const colour = (i: number) => ({ type: 'color', from: 2 * i, to: 2 * i + 1, color: 'red' });
  const colours = Array.from({ length: marks }, (_, i) => colour(i));
  const marked = { ...paragraph('ab'.repeat(marks)), id: 'marked', marks: { text: colours } };
  const children = Array.from({ length: blocks - 3 }, (_, i) => ({ ...kept, id: `c${i}` }));
  return body(marked, { id: 'q', type: 'quote', props: {}, fields: {}, slots: { body: children } });
}

describe('a stored document', () => {
  it('loads format-1.json and stores it back unchanged', () => {
    const loaded = fromStored(format1, registry, counter());
    if (!loaded.ok) throw new Error(`format-1.json refused: ${JSON.stringify(loaded)}`);
    expect(toStored(loaded.doc)).toEqual(format1);
    expect(fromStored(toStored(loaded.doc), registry, counter())).toEqual(loaded);
  });

  it('reloads equal to the doc after every edit', () =>
    eachSeed((seed) => {
      const random = seeded(seed);
      const newId = counter('n');
      let doc = docOf([empty]);
      for (let step = 0; step < 50; step += 1) {
        const op = randomOp(doc, random, newId, markedKinds, true);
        doc = apply(doc, op, registry).doc;
        const where = `step ${step} ${JSON.stringify(op)}`;
        expect(fromStored(toStored(doc), registry, counter()), where).toEqual({ ok: true, doc });
      }
    }));

  it('loads an empty block list as one empty paragraph', () => {
    const doc = docOf([empty]);
    expect(fromStored({ format: 1, blocks: [] }, registry, counter())).toEqual({ ok: true, doc });
  });

  it.each([
    [
      'field text of exactly 20 000 characters',
      body({ ...paragraph('a'.repeat(20_000 - 'Kept'.length)), id: 'long' }),
    ],
    ['1 000 blocks with slot children and 500 colour marks in a field', capped(1_000, 500)],
  ])('loads %s', (_name, json) => {
    expect(fromStored(json, registry, counter())).toMatchObject({ ok: true });
  });

  const image = (src: string) => {
    return { id: 'bad', type: 'image', props: { src }, fields: { caption: '', alt: '' } };
  };
  const callout = (id: string, tone: string, children: object[] = []) => {
    return { id, type: 'callout', props: { tone }, fields: {}, slots: { body: children } };
  };

  it.each([
    ['an unknown type', body({ id: 'bad', type: 'table', props: {}, fields: {} })],
    [
      'heading level 7',
      body({ id: 'bad', type: 'heading', props: { level: 7 }, fields: { text: 'Title' } }),
    ],
    ['callout tone x', body(callout('bad', 'x'))],
    ['an extra field', body({ ...paragraph('a'), fields: { text: 'a', title: 'b' } })],
    ['a missing field', body({ ...image(''), fields: { caption: '' } })],
    [
      'an extra props key',
      body({ id: 'bad', type: 'heading', props: { level: 2, size: 'l' }, fields: { text: 'a' } }),
    ],
    ['an unknown block key', body({ ...paragraph('a'), title: 'a' })],
    ['NUL', body(paragraph('a\0b'))],
    ['a lone surrogate', body(paragraph('a\ud800b'))],
    [
      'a javascript: link',
      body(paragraph('link', { type: 'link', from: 0, to: 4, href: 'javascript:alert(1)' })),
    ],
    [
      'an off-palette colour',
      body(paragraph('red', { type: 'color', from: 0, to: 3, color: 'pink' })),
    ],
    ['an image of another tenant', body(image('https://blob.example.test/tenants/t2/a.webp'))],
    ['a slot child with slots', body(callout('box', 'info', [callout('bad', 'info')]))],
    ['a duplicate id', body({ ...kept, fields: { text: 'Again' } }), ['kept']],
    ['text 20 001', body(paragraph('a'.repeat(20_001 - 'Kept'.length))), [], 'size', 'text'],
    ['1 001 blocks with slot children', capped(1_001, 500), [], 'size', 'blocks'],
    ['501 marks in a field', capped(1_000, 501), [], 'size', 'marks'],
    ['format 2', { format: 2, blocks: [kept] }, [], 'format'],
    ['blocks that are no list', { format: 1, blocks: { kept } }, [], 'shape'],
    ['an id outside the pattern', body({ ...kept, id: 'a b' }), [], 'shape'],
  ])(
    'refuses %s and names the refused blocks',
    (_name, json, blockIds = ['bad'], reason = 'invalid', cap?: string) => {
      const refused = { ok: false, reason, blockIds, ...(cap && { cap }) };
      expect(fromStored(json, registry, counter())).toEqual(refused);
    },
  );
});
