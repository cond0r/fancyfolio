import { caret, caretAtEndOf, cleared } from './commands.ts';
import { maxText } from './document.ts';
import { placeOf } from './tree.ts';
import type {
  Block,
  BlockId,
  DocView,
  ImportAdapter,
  Op,
  Parent,
  Result,
  Selection,
} from './types.ts';

function inserted(blocks: readonly Block[], parent: Parent, index: number): Op[] {
  const slotted = new Map<BlockId, { readonly parent: Parent; readonly index: number }>();
  for (const block of blocks) {
    for (const [slot, children] of Object.entries(block.slots ?? {})) {
      children.forEach((id, at) => {
        slotted.set(id, { parent: { blockId: block.id, slot }, index: at });
      });
    }
  }
  let next = index;
  return blocks.map((block) => {
    const place = slotted.get(block.id) ?? { parent, index: next++ };
    const slots =
      block.slots && Object.fromEntries(Object.keys(block.slots).map((slot) => [slot, []]));
    return { kind: 'insertBlock', block: { ...block, ...(slots && { slots }) }, ...place };
  });
}

function read(
  imports: readonly ImportAdapter[],
  text: string,
  newId: () => BlockId,
): readonly [Block, ...Block[]] | undefined {
  if (text.length > maxText) return undefined;
  for (const { blocks } of imports) {
    const [first, ...rest] = blocks(text, newId) ?? [];
    if (first !== undefined) return [first, ...rest];
  }
  return undefined;
}

function paragraphCaret(view: DocView, at: Selection) {
  if (at.kind !== 'text' || at.field !== 'text') return undefined;
  const paragraph = view.blocks.get(at.blockId);
  if (paragraph?.type !== 'paragraph') return undefined;
  return { ...at, length: (paragraph.fields.text ?? '').length };
}

function placed(
  view: DocView,
  at: NonNullable<ReturnType<typeof paragraphCaret>>,
  blocks: readonly [Block, ...Block[]],
  newId: () => BlockId,
): Result {
  const place = placeOf(view, at.blockId);
  if (place === undefined) return undefined;
  const { parent, index } = place;
  const last = blocks.at(-1) ?? blocks[0];
  if (at.from === 0 && at.to === at.length) {
    const removed: Op = { kind: 'removeBlock', blockId: at.blockId };
    return {
      ops: [...inserted(blocks, parent, index + 1), removed],
      selection: caretAtEndOf(last),
    };
  }
  if (at.from === 0) {
    return {
      ops: [...cleared(at), ...inserted(blocks, parent, index)],
      selection: caret(at.blockId, 'text', 0),
    };
  }
  if (at.to === at.length) {
    return {
      ops: [...cleared(at), ...inserted(blocks, parent, index + 1)],
      selection: caretAtEndOf(last),
    };
  }
  const tail = newId();
  const split: Op = {
    kind: 'splitBlock',
    blockId: at.blockId,
    field: 'text',
    offset: at.from,
    newId: tail,
    type: 'paragraph',
    props: {},
  };
  return {
    ops: [...cleared(at), split, ...inserted(blocks, parent, index + 1)],
    selection: caret(tail, 'text', 0),
  };
}

export function pasted(
  view: DocView,
  at: Selection,
  text: string,
  imports: readonly ImportAdapter[],
  newId: () => BlockId,
): readonly Result[] {
  const target = paragraphCaret(view, at);
  if (target === undefined || !text.includes('\n')) return [];
  const blocks = read(imports, text, newId);
  return blocks ? [placed(view, target, blocks, newId)] : [];
}

export function imported(
  view: DocView,
  at: Selection,
  text: string,
  imports: readonly ImportAdapter[],
  newId: () => BlockId,
): readonly Result[] {
  const blocks = read(imports, text, newId);
  if (blocks === undefined) return [];
  const target = paragraphCaret(view, at);
  const last = blocks.at(-1) ?? blocks[0];
  const appended = { ops: inserted(blocks, null, view.ids.length), selection: caretAtEndOf(last) };
  return [target && placed(view, target, blocks, newId), appended];
}
