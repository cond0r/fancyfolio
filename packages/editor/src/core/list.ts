import type { List, ListItem, Paragraph } from 'mdast';
import { stringifyMarkdown } from '../dialect.ts';
import { escapedInline, hasKeys, inlineOf, phrasing, schema } from './model.ts';
import type { Block, BlockId, Component, DocView, Item, ListProps, Op, RunCodec } from './types.ts';

const deepest = 5;

function isListProps(value: unknown): value is ListProps {
  if (!hasKeys(value, ['ordered', 'depth'])) return false;
  const depth = Reflect.get(value, 'depth');
  return (
    typeof Reflect.get(value, 'ordered') === 'boolean' &&
    typeof depth === 'number' &&
    Number.isInteger(depth) &&
    depth >= 0 &&
    depth <= deepest
  );
}

function propsOf(block: Block): ListProps {
  if (!isListProps(block.props)) throw new Error(`block ${block.id} has no list props`);
  return block.props;
}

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
  let depth = -1;
  let ordered = false;
  for (const block of blocks) {
    const stored = propsOf(block);
    const run = runs.at(-1);
    depth = Math.min(stored.depth, depth + 1);
    const tidy = depth === stored.depth ? block : { ...block, props: { ...stored, depth } };
    if (run === undefined || (depth === 0 && stored.ordered !== ordered)) runs.push([tidy]);
    else run.push(tidy);
    if (depth === 0) ordered = stored.ordered;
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

function groupsIn(view: DocView, ids: readonly BlockId[]): Block[][] {
  const groups: Block[][] = [[]];
  for (const id of ids) {
    const block = view.blocks.get(id);
    if (block?.type === list.name) groups.at(-1)?.push(block);
    else if (groups.at(-1)?.length !== 0) groups.push([]);
  }
  return groups;
}

function clamped(op: Op, view: DocView): Op[] {
  if (op.kind === 'insertText' || op.kind === 'deleteText' || op.kind === 'markText') return [];
  const lists = [
    view.ids,
    ...view.ids.flatMap((id) => Object.values(view.blocks.get(id)?.slots ?? {})),
  ];
  return lists.flatMap((ids) =>
    groupsIn(view, ids).flatMap((group) => {
      const tidy = runsOf(group).flat();
      return group.flatMap((block, index): Op[] => {
        const props = tidy[index]?.props;
        return props === undefined || props === block.props
          ? []
          : [{ kind: 'setProps', blockId: block.id, props }];
      });
    }),
  );
}

export const list: Component<'listItem', ListProps, 'text', never, RunCodec<ListProps, 'text'>> = {
  name: 'listItem',
  props: schema(isListProps),
  fields: ['text'],
  labels: { text: 'List item' },
  marks: ['text'],
  markdown: {
    match: 'list',
    read(node) {
      const items: Item<ListProps, 'text'>[] = [];
      return node.type === 'list' && itemsIn(node, 0, items) ? items : undefined;
    },
    runs: runsOf,
    write: written,
  },
  transform: clamped,
};
