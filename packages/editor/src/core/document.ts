import { docOf, hasKeys, isRecord } from './model.ts';
import { emptyParagraph, plan } from './ops.ts';
import { relinked } from './tree.ts';
import type {
  Block,
  BlockId,
  Change,
  Doc,
  DocView,
  Parent,
  Refused,
  Registry,
  Restored,
  SizeCap,
  StoredChild,
  StoredDocument,
  StoredInput,
} from './types.ts';

export { registryOf } from './registry.ts';

const format = 1;
export const maxText = 20_000;
export const maxBlocks = 1_000;
export const maxMarks = 500;
const idPattern = /^[A-Za-z0-9_-]{1,64}$/;
const childKeys: readonly string[] = ['id', 'type', 'props', 'fields', 'marks'];
const blockKeys: readonly string[] = [...childKeys, 'slots'];

function refused(reason: 'format' | 'shape'): Restored {
  return { ok: false, reason, blockIds: [] };
}

function hasId(value: unknown): value is StoredInput {
  return isRecord(value) && typeof value.id === 'string' && idPattern.test(value.id);
}

function entriesOf(blocks: unknown) {
  if (!Array.isArray(blocks)) return undefined;
  const entries: { input: StoredInput; parent: Parent; keys: readonly string[] }[] = [];
  for (const block of blocks) {
    if (!hasId(block)) return undefined;
    const { slots } = block;
    if (slots === undefined) {
      entries.push({ input: block, parent: null, keys: blockKeys });
      continue;
    }
    if (!isRecord(slots)) return undefined;
    const lists = Object.entries(slots);
    const emptied = Object.fromEntries(lists.map(([slot]) => [slot, []]));
    entries.push({ input: { ...block, slots: emptied }, parent: null, keys: blockKeys });
    for (const [slot, children] of lists) {
      if (!Array.isArray(children) || !children.every(hasId)) return undefined;
      const parent = { blockId: block.id, slot };
      for (const child of children) entries.push({ input: child, parent, keys: childKeys });
    }
  }
  return entries;
}

function overCap(inputs: readonly object[]): SizeCap | undefined {
  if (inputs.length > maxBlocks) return 'blocks';
  let length = 0;
  for (const input of inputs) {
    const fields = Reflect.get(input, 'fields');
    const marks = Reflect.get(input, 'marks');
    if (isRecord(fields)) {
      for (const text of Object.values(fields)) if (typeof text === 'string') length += text.length;
    }
    const lists = isRecord(marks) ? Object.values(marks) : [];
    if (lists.some((list) => Array.isArray(list) && list.length > maxMarks)) return 'marks';
  }
  return length > maxText ? 'text' : undefined;
}

function planned(view: DocView, op: unknown, registry: Registry): Change | undefined {
  try {
    return plan(view, op, registry).change;
  } catch (error) {
    if (error instanceof RangeError) return undefined;
    throw error;
  }
}

export function fromStored(json: unknown, registry: Registry, newId: () => BlockId): Restored {
  if (!isRecord(json)) return refused('shape');
  if (json.format !== format) return refused('format');
  const entries = hasKeys(json, ['format', 'blocks']) ? entriesOf(json.blocks) : undefined;
  if (entries === undefined) return refused('shape');
  const cap = overCap(entries.map(({ input }) => input));
  if (cap !== undefined) return { ok: false, reason: 'size', cap, blockIds: [] };
  const blocks = new Map<BlockId, Block>();
  const parents = new Map<BlockId, Parent>();
  let ids: readonly BlockId[] = [];
  const view: DocView = {
    get ids() {
      return ids;
    },
    blocks,
    parentOf: (id) => parents.get(id),
  };
  const seen = new Set<BlockId>();
  const blockIds = new Set<BlockId>();
  for (const { input, parent, keys } of entries) {
    if (parent !== null && blockIds.has(parent.blockId)) continue;
    const fresh = !seen.has(input.id) && Object.keys(input).every((key) => keys.includes(key));
    seen.add(input.id);
    const list = parent === null ? ids : blocks.get(parent.blockId)?.slots?.[parent.slot];
    const op = { kind: 'insertBlock', block: input, parent, index: list?.length ?? 0 };
    const change = fresh ? planned(view, op, registry) : undefined;
    if (change === undefined) {
      blockIds.add(input.id);
      continue;
    }
    for (const [id, at] of relinked(view, change)) {
      if (at === undefined) parents.delete(id);
      else parents.set(id, at);
    }
    for (const block of change.put) blocks.set(block.id, block);
    ids = change.ids ?? ids;
  }
  if (blockIds.size > 0) return { ok: false, reason: 'invalid', blockIds: [...blockIds] };
  if (ids.length === 0) return { ok: true, doc: docOf([emptyParagraph(newId())]) };
  return { ok: true, doc: { ids, blocks, sources: new Map() } };
}

function without(list: unknown, ids: ReadonlySet<BlockId>): unknown {
  if (!Array.isArray(list)) return list;
  return list
    .filter(
      (block: unknown) => !(isRecord(block) && typeof block.id === 'string' && ids.has(block.id)),
    )
    .map((block: unknown) => {
      if (!isRecord(block) || !isRecord(block.slots)) return block;
      const slots = Object.entries(block.slots).map(([slot, children]) => [
        slot,
        without(children, ids),
      ]);
      return { ...block, slots: Object.fromEntries(slots) };
    });
}

export function remainderOf(
  json: unknown,
  refused: Refused,
  registry: Registry,
  newId: () => BlockId,
): Doc | undefined {
  if (refused.reason !== 'invalid' || !isRecord(json)) return undefined;
  const rest = fromStored(
    { ...json, blocks: without(json.blocks, new Set(refused.blockIds)) },
    registry,
    newId,
  );
  return rest.ok ? rest.doc : undefined;
}

export function toStored(doc: Doc): StoredDocument {
  const blockOf = (id: BlockId): Block => {
    const block = doc.blocks.get(id);
    if (block === undefined) throw new RangeError(`the doc lists a missing block ${id}`);
    return block;
  };
  const stored = ({ id, type, props, fields, marks }: Block): StoredChild => ({
    id,
    type,
    props,
    fields,
    ...(marks && { marks }),
  });
  return {
    format,
    blocks: doc.ids.map((id) => {
      const block = blockOf(id);
      if (block.slots === undefined) return stored(block);
      const lists = Object.entries(block.slots);
      const slots = lists.map(([slot, list]) => [
        slot,
        list.map((child) => stored(blockOf(child))),
      ]);
      return { ...stored(block), slots: Object.fromEntries(slots) };
    }),
  };
}
