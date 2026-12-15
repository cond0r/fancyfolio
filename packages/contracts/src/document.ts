import * as v from 'valibot';
import { LIMITS } from './limits.ts';

type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };
type JsonObject = { readonly [key: string]: Json };

function isJson(value: unknown): value is Json {
  const pending = [value];
  const seen = new Set<object>();
  while (pending.length > 0) {
    const item = pending.pop();
    if (item === null || ['string', 'boolean'].includes(typeof item)) continue;
    if (typeof item === 'number' && Number.isFinite(item)) continue;
    if (typeof item !== 'object' || seen.has(item)) return false;
    seen.add(item);
    for (const child of Object.values(item)) pending.push(child);
  }
  return true;
}

function withinBodyLimit(body: unknown): boolean {
  try {
    return JSON.stringify(body).length <= LIMITS.bodyJson;
  } catch {
    // deep nesting overflows the stack of JSON.stringify
    return false;
  }
}

type Slotted = { readonly slots?: { readonly [slot: string]: readonly unknown[] } };

function blockCount({ blocks }: { readonly blocks: readonly Slotted[] }): number {
  let count = blocks.length;
  for (const { slots } of blocks) {
    for (const children of Object.values(slots ?? {})) count += children.length;
  }
  return count;
}

const name = v.pipe(v.string(), v.nonEmpty());

const reserved = ['__proto__', 'prototype', 'constructor'];

// valibot's record drops these keys silently, so the caps would not count them
function record<const T extends v.GenericSchema>(item: T) {
  return v.pipe(
    v.custom<Record<string, unknown>>(
      (value) =>
        typeof value === 'object' &&
        value !== null &&
        !reserved.some((key) => Object.hasOwn(value, key)),
    ),
    v.record(name, item),
  );
}

const props = v.custom<JsonObject>(
  (value) => typeof value === 'object' && value !== null && !Array.isArray(value) && isJson(value),
);

const mark = v.strictObject({
  type: name,
  from: v.number(),
  to: v.number(),
  href: v.optional(v.string()),
  color: v.optional(v.string()),
});

const child = {
  id: v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{1,64}$/)),
  type: name,
  props,
  fields: record(v.string()),
  marks: v.optional(
    record(
      v.pipe(v.array(mark), v.maxLength(LIMITS.marks, `At most ${LIMITS.marks} marks in a field`)),
    ),
  ),
};

const storedChild = v.strictObject(child);

const storedBlock = v.strictObject({
  ...child,
  slots: v.optional(record(v.array(storedChild))),
});

export const storedDocument = v.pipe(
  v.strictObject({
    format: v.pipe(v.number(), v.integer(), v.minValue(1)),
    blocks: v.array(storedBlock),
  }),
  v.check((body) => withinBodyLimit(body), `At most ${LIMITS.bodyJson} characters as JSON`),
  v.check((body) => blockCount(body) <= LIMITS.blocks, `At most ${LIMITS.blocks} blocks`),
);

export type StoredDocument = v.InferOutput<typeof storedDocument>;
