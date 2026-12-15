import { vi } from 'vitest';
import { hasKeys, isRaw, noProps, sameJson, schema } from '../src/core/model.ts';
import type {
  AnyComponent,
  Block,
  BlockKind,
  Component,
  Doc,
  Mark,
  NoProps,
  Op,
  Span,
} from '../src/core/types.ts';
import { containerDirective, leafDirective } from '../src/markdown/directive.ts';
import type { Codecs } from '../src/markdown/types.ts';

export type Random = { int(below: number): number; pick<T>(items: readonly T[]): T };

export function seeded(seed: number): Random {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (below: number) => Math.floor(next() * below);
  return { int, pick: (items) => items[int(items.length)] as (typeof items)[number] };
}

export function counter(prefix = 'b'): () => string {
  let next = 0;
  return () => `${prefix}${next++}`;
}

export function answeringLater(): { schema: AnyComponent['props']; handled: () => boolean } {
  const answer = Promise.reject(new Error('the schema answered later'));
  const then = vi.spyOn(answer, 'then');
  return {
    schema: { '~standard': { version: 1, vendor: 'test', validate: () => answer } },
    handled: () => then.mock.calls.some(([, onRejected]) => typeof onRejected === 'function'),
  };
}

const toneProps = schema(
  (value): value is { readonly tone: string } =>
    hasKeys(value, ['tone']) && typeof Reflect.get(value, 'tone') === 'string',
);

export const callout: Component<'callout', { readonly tone: string }, never, 'body'> = {
  name: 'callout',
  props: toneProps,
  fields: [],
  labels: {},
  slots: ['body'],
};

export const metric: Component<'metric', NoProps, 'value'> = {
  name: 'metric',
  props: noProps,
  fields: ['value'],
  labels: { value: 'Value' },
};

export const marked: Component<'marked', NoProps, 'text'> = {
  name: 'marked',
  props: noProps,
  fields: ['text'],
  labels: { text: 'Text' },
  marks: ['text'],
};

export const hostCodecs = {
  callout: containerDirective({
    name: 'callout',
    props: toneProps,
    keys: ['tone'],
    attributes: [],
    slot: 'body',
  }),
  metric: leafDirective({ name: 'metric', props: noProps, keys: [], attributes: ['value'] }),
  marked: leafDirective({ name: 'marked', props: noProps, keys: [], attributes: ['text'] }),
} satisfies Codecs<readonly [typeof callout, typeof metric, typeof marked]>;

export const safeHref = (href: string) => href.startsWith('https://');

const seeds = process.env.EDITOR_SEED
  ? [Number(process.env.EDITOR_SEED)]
  : Array.from({ length: 40 }, (_, i) => i + 1);

export async function eachSeed(check: (seed: number) => void | Promise<void>, runs = seeds.length) {
  for (const seed of seeds.slice(0, runs)) {
    try {
      await check(seed);
    } catch (error) {
      if (error instanceof Error) error.message = `EDITOR_SEED=${seed}: ${error.message}`;
      throw error;
    }
  }
}

const pieces = [
  'a',
  'word',
  ' ',
  '  ',
  '\n',
  '\n\n',
  '\t',
  ':',
  '::metric',
  ':::note',
  '10:30',
  'Status:done',
  '#',
  '# ',
  '*',
  '_',
  '-',
  '- ',
  '1. ',
  '>',
  '`',
  '```',
  '<div>',
  '[a]',
  '[^1]',
  '|',
  '\\',
  '&amp;',
  '===',
  '=',
  'color[',
  '---',
  'é',
  '\u00a0',
  '\\\n',
  '😀',
  'https://example.test',
];

export const kinds: readonly BlockKind[] = [
  { type: 'paragraph', props: {} },
  { type: 'paragraph', props: {} },
  { type: 'heading', props: { level: 1 } },
  { type: 'heading', props: { level: 2 } },
  { type: 'heading', props: { level: 3 } },
  { type: 'heading', props: { level: 6 } },
  { type: 'raw', props: {} },
];

export const markedKinds: readonly BlockKind[] = [...kinds, { type: marked.name, props: {} }];

const markTypes = ['bold', 'italic', 'strike', 'code', 'link', 'highlight', 'color'] as const;

export function randomText(random: Random, max = 4): string {
  return Array.from({ length: 1 + random.int(max) }, () => random.pick(pieces)).join('');
}

function boundaries(text: string): number[] {
  const offsets = [0];
  for (const char of text) offsets.push((offsets.at(-1) ?? 0) + char.length);
  return offsets;
}

function pair(random: Random, text: string): [number, number] {
  const offsets = boundaries(text);
  const a = random.pick(offsets);
  const b = random.pick(offsets);
  return a <= b ? [a, b] : [b, a];
}

function spanIn(random: Random, text: string, type: Mark['type']): Span | undefined {
  const [from, to] = pair(random, text);
  if (from === to || (type === 'code' && text.slice(from, to).includes('\n'))) return undefined;
  if (type === 'color') return { from, to, color: random.pick(['red', 'blue'] as const) };
  return type === 'link'
    ? { from, to, href: random.pick(['https://a.test', 'https://b.test']) }
    : { from, to };
}

export function randomMarks(random: Random, text: string): Mark[] {
  const type = random.pick(markTypes);
  const span = spanIn(random, text, type);
  return span ? [{ type, ...span }] : [];
}

function movable(from: string, text: string, to: string, kept = ''): boolean {
  if (isRaw(from) && isRaw(to) && text !== '' && kept !== '') return false;
  return text === '' || isRaw(from) === isRaw(to);
}

function isSameKind(a: BlockKind, b: BlockKind): boolean {
  return a.type === b.type && sameJson(a.props, b.props);
}

export function randomOp(
  doc: Doc,
  random: Random,
  newId: () => string,
  kindsAllowed = kinds,
  structural = false,
  removable = doc.ids.length > 1,
  blank?: BlockKind,
): Op {
  const inserted = (): Op => {
    const { type, props } = random.pick(kindsAllowed);
    const fields = { text: random.int(3) === 0 ? '' : randomText(random) };
    const at = random.int(doc.ids.length + 1);
    return {
      kind: 'insertBlock',
      block: { id: newId(), type, props, fields },
      parent: null,
      index: at,
    };
  };
  if (doc.ids.length === 0) return inserted();
  const index = random.int(doc.ids.length);
  const blockId = doc.ids[index] as string;
  const block = doc.blocks.get(blockId) as Block;
  const text: string | undefined = block.fields.text;
  const holds = Object.values(block.slots ?? {}).some((ids) => ids.length > 0);
  const field = 'text';
  const takes = (type: string) => type === marked.name;
  const keeps = (type: string) => block.marks === undefined || takes(type);
  for (;;) {
    switch (random.int(structural ? 9 : 5)) {
      case 0: {
        if (text === undefined) break;
        if (takes(block.type) && random.int(2) === 0) {
          const [from, to] = pair(random, text);
          const mark = random.pick(markTypes);
          const span = spanIn(random, text.slice(from, to), mark);
          const spans = span ? [{ ...span, from: span.from + from, to: span.to + from }] : [];
          if (from < to) return { kind: 'markText', blockId, field, mark, from, to, spans };
          break;
        }
        const offset = random.pick(boundaries(text));
        const typed = randomText(random);
        const marks = takes(block.type) ? randomMarks(random, typed) : [];
        return {
          kind: 'insertText',
          blockId,
          field,
          offset,
          text: typed,
          ...(marks.length > 0 && { marks }),
        };
      }
      case 1: {
        if (text === undefined) break;
        const [from, to] = pair(random, text);
        if (from < to) return { kind: 'deleteText', blockId, field, from, to };
        break;
      }
      case 2: {
        if (text === undefined) break;
        const offset = random.pick(boundaries(text));
        const tail = text.slice(offset);
        const head = text.slice(0, offset);
        const allowed = kindsAllowed.filter(
          (kind) => movable(block.type, tail, kind.type, head) && keeps(kind.type),
        );
        if (allowed.length > 0) {
          const { type, props } = random.pick(allowed);
          return { kind: 'splitBlock', blockId, field, offset, newId: newId(), type, props };
        }
        break;
      }
      case 3: {
        const previous = doc.blocks.get(doc.ids[removable ? index - 1 : -1] ?? '');
        const kept: string | undefined = previous?.fields.text;
        if (
          previous !== undefined &&
          text !== undefined &&
          kept !== undefined &&
          movable(block.type, text, previous.type, kept) &&
          keeps(previous.type)
        ) {
          return { kind: 'mergeBlocks', blockId };
        }
        break;
      }
      case 4: {
        const allowed = [...kindsAllowed, ...(blank && text === '' ? [blank] : [])].filter(
          (kind) =>
            !isSameKind(kind, block) &&
            movable(block.type, text ?? '', kind.type) &&
            keeps(kind.type),
        );
        if (allowed.length > 0 && !holds) {
          return { kind: 'setType', blockId, ...random.pick(allowed) };
        }
        break;
      }
      case 5: {
        const levels = kindsAllowed.filter(
          (kind) => kind.type === block.type && !isSameKind(kind, block),
        );
        if (levels.length > 0)
          return { kind: 'setProps', blockId, props: random.pick(levels).props };
        break;
      }
      case 6:
        return inserted();
      case 7:
        return { kind: 'moveBlock', blockId, parent: null, index: random.int(doc.ids.length) };
      default:
        if (removable && !holds) return { kind: 'removeBlock', blockId };
    }
  }
}

export function docProblems(doc: Doc): string[] {
  const problems: string[] = [];
  if (doc.ids.length === 0) problems.push('no blocks');
  if (new Set(doc.ids).size !== doc.ids.length) problems.push('duplicate ids');
  if (doc.blocks.size !== doc.ids.length) problems.push('blocks outside the order');
  for (const id of doc.ids) {
    const block = doc.blocks.get(id);
    if (block === undefined || block.id !== id) {
      problems.push(`missing block ${id}`);
      continue;
    }
    for (const text of Object.values(block.fields)) {
      if (!text.isWellFormed() || /[\r\0]/.test(text)) problems.push(`bad text ${id}`);
    }
    for (const [name, marks] of Object.entries(block.marks ?? {})) {
      if (markProblems(block.fields[name], marks)) problems.push(`bad marks ${id}`);
    }
    const level = block.type === 'heading' ? Reflect.get(Object(block.props), 'level') : 1;
    if (![1, 2, 3, 4, 5, 6].includes(level)) problems.push(`bad level ${id}`);
  }
  return problems;
}

function markProblems(text: string | undefined, marks: readonly Mark[]): boolean {
  const inPair = (at: number) =>
    /[\ud800-\udbff]/.test(text?.[at - 1] ?? '') && /[\udc00-\udfff]/.test(text?.[at] ?? '');
  return (
    text === undefined ||
    marks.length === 0 ||
    marks.some((mark, i) => {
      const before = marks[i - 1];
      const rank = (each: Mark) => markTypes.indexOf(each.type);
      const joins =
        before?.type === mark.type && before.href === mark.href && before.color === mark.color;
      return (
        mark.from < 0 ||
        mark.from >= mark.to ||
        mark.to > text.length ||
        inPair(mark.from) ||
        inPair(mark.to) ||
        (mark.type === 'code' && text.slice(mark.from, mark.to).includes('\n')) ||
        (mark.type === 'link') !== (mark.href !== undefined) ||
        (mark.type === 'color') !== (mark.color !== undefined) ||
        (before !== undefined && rank(before) > rank(mark)) ||
        (before?.type === mark.type &&
          (before.to > mark.from || (joins && before.to === mark.from)))
      );
    })
  );
}

export function snapshot(doc: Doc): Block[] {
  return doc.ids.map((id) => doc.blocks.get(id) as Block);
}
