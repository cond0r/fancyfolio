import type { List, ListItem, Paragraph } from 'mdast';
import { deepest, propsOf, settled } from '../core/list.ts';
import type { Block, HeadingProps, ImageProps, ListProps, NoProps } from '../core/types.ts';
import { stringifyMarkdown } from '../dialect.ts';
import { callout, metric } from '../portfolio.ts';
import { containerDirective, leafDirective } from './directive.ts';
import { escapedInline, inlineOf, phrasing } from './mdast.ts';
import type { Codec, Item, RunCodec } from './types.ts';

const paragraph: Codec<NoProps, 'text'> = {
  match: 'paragraph',
  read(node) {
    if (node.type !== 'paragraph') return undefined;
    const inline = inlineOf(node);
    return inline && { props: {}, fields: { text: inline.text }, marks: { text: inline.marks } };
  },
  write: (block) => ({
    type: 'paragraph',
    children: phrasing(block.fields.text, block.marks?.text ?? []),
  }),
  escaped: (block) =>
    escapedInline(block.fields.text, block.marks?.text ?? [], (lines, index) =>
      lines[index] === '' || lines[index - 1] === '' ? '&#10;' : '\n',
    ),
};

const heading: Codec<HeadingProps, 'text'> = {
  match: 'heading',
  read(node) {
    if (node.type !== 'heading') return undefined;
    const inline = inlineOf(node);
    return (
      inline && {
        props: { level: node.depth },
        fields: { text: inline.text },
        marks: { text: inline.marks },
      }
    );
  },
  write: (block) => ({
    type: 'heading',
    depth: block.props.level,
    children: phrasing(block.fields.text, block.marks?.text ?? []),
  }),
  escaped(block) {
    const text = escapedInline(block.fields.text, block.marks?.text ?? [], () => '&#10;');
    return `${'#'.repeat(block.props.level)}${text === '' ? '' : ` ${text}`}`;
  },
};

const code: Codec<NoProps, 'language' | 'text'> = {
  match: 'code',
  read(node) {
    if (node.type !== 'code' || node.meta || node.data?.dialectFallback) return undefined;
    return { props: {}, fields: { language: node.lang ?? '', text: node.value } };
  },
  write: (block) => ({
    type: 'code',
    lang: block.fields.language || null,
    meta: null,
    value: block.fields.text,
  }),
};

const quote: Codec<NoProps, never, 'body'> = {
  match: 'blockquote',
  read(node) {
    if (node.type !== 'blockquote') return undefined;
    const body =
      node.children.length > 0 ? node.children : [{ type: 'paragraph' as const, children: [] }];
    return { props: {}, fields: {}, slots: { body } };
  },
  write: (_block, slots) => ({ type: 'blockquote', children: [...slots.body] }),
};

const divider: Codec<NoProps, never> = {
  match: 'thematicBreak',
  read: (node) => (node.type === 'thematicBreak' ? { props: {}, fields: {} } : undefined),
  write: () => ({ type: 'thematicBreak' }),
};

const image: Codec<ImageProps, 'caption' | 'alt'> = {
  match: 'image',
  read(node) {
    const [only, ...rest] = node.type === 'paragraph' ? node.children : [];
    if (only?.type !== 'image' || rest.length > 0) return undefined;
    return {
      props: { src: only.url },
      fields: { caption: only.title ?? '', alt: only.alt ?? '' },
    };
  },
  write({ props: { src }, fields: { caption, alt } }) {
    if (src === '' && caption === '' && alt === '') return { type: 'paragraph', children: [] };
    const title = caption === '' ? null : caption;
    return { type: 'paragraph', children: [{ type: 'image', url: src, alt, title }] };
  },
};

function itemsIn(node: List, depth: number, into: Item<ListProps, 'text'>[]): boolean {
  if (depth > deepest || node.spread || (node.ordered === true && node.start !== 1)) return false;
  const ordered = node.ordered === true;
  return node.children.every((child) => {
    const [first, ...rest] = child.children;
    const lead = first?.type === 'paragraph' ? first : undefined;
    const inline = lead === undefined ? { text: '', marks: [] } : inlineOf(lead);
    if (child.spread || child.checked != null || inline === undefined) return false;
    into.push({
      props: { ordered, depth },
      fields: { text: inline.text },
      marks: { text: inline.marks },
    });
    const lists = lead === undefined ? child.children : rest;
    return lists.every((each) => each.type === 'list' && itemsIn(each, depth + 1, into));
  });
}

function runsOf(blocks: readonly Block[]): Block[][] {
  const runs: Block[][] = [];
  for (const block of settled(blocks, true)) {
    const { ordered, depth } = propsOf(block);
    const run = runs.at(-1);
    const first = run?.[0];
    if (first !== undefined && (depth > 0 || propsOf(first).ordered === ordered)) run?.push(block);
    else runs.push([block]);
  }
  return runs;
}

function listOf(ordered: boolean): List {
  return { type: 'list', ordered, start: ordered ? 1 : null, spread: false, children: [] };
}

function paragraphOf(text: string, block: Block, escaped: boolean): Paragraph {
  const marks = block.marks?.text ?? [];
  if (!escaped) return { type: 'paragraph', children: phrasing(text, marks) };
  const value = escapedInline(text, marks, (lines, index) =>
    lines[index] === '' || lines[index - 1] === '' ? '&#10;' : '\n',
  );
  return { type: 'paragraph', children: [{ type: 'html', value }] };
}

function written(run: readonly Block[], escaped: boolean): string {
  const [first] = run;
  if (first === undefined) throw new RangeError('a list run has no items');
  const root = listOf(propsOf(first).ordered);
  const open: List[] = [root];
  for (const block of run) {
    const { ordered, depth } = propsOf(block);
    open.length = Math.min(open.length, depth + 1);
    if (open[depth]?.ordered !== ordered) {
      const parent = open[depth - 1]?.children.at(-1);
      if (parent === undefined) throw new Error(`list item ${block.id} has no item to nest in`);
      if (parent.children.length === 0) parent.children.push({ type: 'paragraph', children: [] });
      const sublist = listOf(ordered);
      parent.children.push(sublist);
      open[depth] = sublist;
    }
    const text = block.fields.text ?? '';
    const children: ListItem['children'] = text === '' ? [] : [paragraphOf(text, block, escaped)];
    open[depth]?.children.push({ type: 'listItem', spread: false, children });
  }
  return stringifyMarkdown({ type: 'root', children: [root] }).replace(/\n$/, '');
}

const listItem: RunCodec<ListProps, 'text'> = {
  match: 'list',
  read(node) {
    const items: Item<ListProps, 'text'>[] = [];
    return node.type === 'list' && itemsIn(node, 0, items) ? items : undefined;
  },
  runs: runsOf,
  write: written,
};

const calloutCodec = containerDirective({
  name: 'callout',
  props: callout.props,
  keys: ['tone'],
  attributes: [],
  slot: 'body',
});

export const codecs = {
  paragraph,
  heading,
  listItem,
  quote,
  code,
  divider,
  image,
  metric: leafDirective({
    name: 'metric',
    props: metric.props,
    keys: [],
    attributes: ['value', 'label'],
    inline: ['value', 'label'],
  }),
  callout: {
    ...calloutCodec,
    read(node) {
      const read = calloutCodec.read(node);
      if (read?.slots?.body.length !== 0) return read;
      return { ...read, slots: { body: [{ type: 'paragraph', children: [] }] } };
    },
  } satisfies typeof calloutCodec,
};
