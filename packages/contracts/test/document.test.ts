import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import format1 from '../../editor/test/fixtures/format-1.json' with { type: 'json' };
import { LIMITS, storedDocument } from '../src/index.ts';

const kept = { id: 'kept', type: 'paragraph', props: {}, fields: { text: '' } };

function sized(length: number) {
  const text = 'a'.repeat(length - JSON.stringify({ format: 1, blocks: [kept] }).length);
  return { format: 1, blocks: [{ ...kept, fields: { text } }] };
}

function capped(blocks: number, marks: number) {
  const text = Array(marks).fill({ type: 'bold', from: 0, to: 1 });
  const body = Array.from({ length: blocks - 2 }, (_, i) => ({ ...kept, id: `c${i}` }));
  const quote = { ...kept, id: 'q', type: 'quote', fields: {}, slots: { body } };
  return { format: 1, blocks: [{ ...kept, marks: { text } }, quote] };
}

describe('storedDocument', () => {
  it.each([
    ['format-1.json', format1],
    [`${LIMITS.bodyJson} characters as JSON`, sized(LIMITS.bodyJson)],
    [
      `${LIMITS.blocks} blocks with slot children and ${LIMITS.marks} marks in a field`,
      capped(LIMITS.blocks, LIMITS.marks),
    ],
  ])('accepts %s', (_name, json) => {
    expect(v.is(storedDocument, json)).toBe(true);
  });

  it.each([
    [`${LIMITS.bodyJson + 1} characters as JSON`, sized(LIMITS.bodyJson + 1)],
    [`${LIMITS.blocks + 1} blocks with slot children`, capped(LIMITS.blocks + 1, LIMITS.marks)],
    [`${LIMITS.marks + 1} marks in a field`, capped(LIMITS.blocks, LIMITS.marks + 1)],
    ['blocks that are no list', { format: 1, blocks: { kept } }],
    ['an id outside the pattern', { format: 1, blocks: [{ ...kept, id: 'a b' }] }],
    ['an unknown block key', { format: 1, blocks: [{ ...kept, title: 'a' }] }],
    [
      'a slot child with slots',
      {
        format: 1,
        blocks: [{ ...kept, type: 'quote', slots: { body: [{ ...kept, id: 'a', slots: {} }] } }],
      },
    ],
    ...['__proto__', 'prototype', 'constructor'].flatMap((key) =>
      [{ slots: { [key]: [] } }, { marks: { [key]: [] } }, { fields: { [key]: '' } }].map(
        (record): [string, unknown] => [
          `a ${key} key in ${Object.keys(record)[0]}`,
          { format: 1, blocks: [{ ...kept, ...record }] },
        ],
      ),
    ),
  ])('refuses %s', (_name, json) => {
    expect(v.is(storedDocument, json)).toBe(false);
  });
});
