import type { List, ListItem, Paragraph } from 'mdast';
import { stringifyMarkdown } from '../dialect.ts';
import { escapedInline, inlineOf, phrasing } from '../markdown/mdast.ts';
import { caret, cleared } from './commands.ts';
import { hasKeys, schema } from './model.ts';
import { placeOf } from './tree.ts';
import type {
  Block,
  BlockId,
  Component,
  Context,
  DocView,
  Item,
  ListProps,
  Op,
  Result,
  RunCodec,
} from './types.ts';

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

function settled(blocks: readonly Block[], written: boolean): Block[] {
  let before: Block | undefined;
  return blocks.map((block) => {
    const stored = propsOf(block);
    const above = before && propsOf(before);
    const depth = Math.min(stored.depth, above === undefined ? 0 : above.depth + 1);
    const nested =
      written &&
      above !== undefined &&
      depth > above.depth &&
      (block.fields.text ?? '') === '' &&
      (before?.fields.text ?? '') !== '';
    const props = nested ? above : { ...stored, depth };
    const same = props.depth === stored.depth && props.ordered === stored.ordered;
    before = same ? block : { ...block, props };
    return before;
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
      const tidy = settled(group, false);
      return group.flatMap((block, index): Op[] => {
        const props = tidy[index]?.props;
        return props === undefined || props === block.props
          ? []
          : [{ kind: 'setProps', blockId: block.id, props }];
      });
    }),
  );
}

function itemAt({ doc, selection }: Context) {
  if (selection.kind !== 'text') return undefined;
  const block = doc.blocks.get(selection.blockId);
  return block?.type === list.name ? { block, props: propsOf(block), selection } : undefined;
}

function deepened(block: Block, depth: number): Result {
  return { ops: [{ kind: 'setProps', blockId: block.id, props: { ...propsOf(block), depth } }] };
}

function outdented(block: Block): Result {
  const { depth } = propsOf(block);
  return depth === 0 ? undefined : deepened(block, depth - 1);
}

function lifted(block: Block): Result {
  return (
    outdented(block) ?? {
      ops: [{ kind: 'setType', blockId: block.id, type: 'paragraph', props: {} }],
    }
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
  commands: {
    insertBreak(context) {
      const at = itemAt(context);
      if (at === undefined) return undefined;
      const { block, props, selection } = at;
      if ((block.fields.text ?? '') === '') return lifted(block);
      const newId = context.newId();
      const split: Op = {
        kind: 'splitBlock',
        blockId: block.id,
        field: 'text',
        offset: selection.from,
        newId,
        type: list.name,
        props,
      };
      return { ops: [...cleared(selection), split], selection: caret(newId, 'text', 0) };
    },
    deleteBackward(context) {
      const at = itemAt(context);
      return at?.selection.to === 0 ? lifted(at.block) : undefined;
    },
    indent(context) {
      const at = itemAt(context);
      const place = at && placeOf(context.doc, at.block.id);
      if (at === undefined || place === undefined) return undefined;
      const before = context.doc.blocks.get(place.list[place.index - 1] ?? '');
      if (before?.type !== list.name) return undefined;
      const most = Math.min(propsOf(before).depth + 1, deepest);
      return at.props.depth < most ? deepened(at.block, at.props.depth + 1) : undefined;
    },
    outdent(context) {
      const at = itemAt(context);
      return at && outdented(at.block);
    },
  },
  transform: clamped,
};
