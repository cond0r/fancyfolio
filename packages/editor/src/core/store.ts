import { atom, createStore, type PrimitiveAtom } from 'jotai/vanilla';
import { selectAtom } from 'jotai/vanilla/utils';
import { lowered, neighbours, presenceAfter, remapped } from './collab.ts';
import { caret, caretAtEndOf, caretIn, cleared, run } from './commands.ts';
import { fromStored, maxText, remainderOf, toStored } from './document.ts';
import { emptyHistory, record, redo, undo } from './history.ts';
import { planAll } from './ops.ts';
import { registryOf } from './registry.ts';
import { parentsOf, placeOf, relinked } from './tree.ts';
import type {
  Block,
  BlockId,
  Change,
  Commands,
  Doc,
  DocView,
  Editor,
  EditorOptions,
  Mark,
  Op,
  Parent,
  Planned,
  Presence,
  RemoteOp,
  Result,
  SaveOutcome,
  SaveState,
  Selection,
  Shape,
  StoredDocument,
} from './types.ts';

const empty: Doc = { ids: [], blocks: new Map(), sources: new Map() };

const unused = () => 'unused';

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

export function createEditor(stored: StoredDocument | undefined, options: EditorOptions): Editor {
  const registry = registryOf(options.components ?? [], options.safeHref);
  const store = createStore();
  const opened = stored === undefined ? undefined : fromStored(stored, registry, options.newId);
  const refused = opened?.ok === false ? opened : undefined;
  const initial =
    opened === undefined
      ? empty
      : opened.ok
        ? opened.doc
        : (remainderOf(stored, opened, registry, options.newId) ?? empty);
  const ids = atom(initial.ids);
  const blocks = new Map<BlockId, PrimitiveAtom<Block>>();
  for (const [id, block] of initial.blocks) blocks.set(id, atom(block));
  const retired = new WeakMap<Op, PrimitiveAtom<Block>>();
  const parents = parentsOf(initial);
  const selection = atom<Selection>({ kind: 'blocks', ids: [] });
  let history = emptyHistory;
  const { collab, imports = [] } = options;
  const handlers = [...registry.components.values(), ...imports];
  const saveState = atom<SaveState>(refused === undefined ? 'idle' : { refused, readOnly: true });
  let saving =
    options.onSave === undefined || refused !== undefined
      ? undefined
      : { onSave: options.onSave, version: options.version };
  let pending: Promise<SaveOutcome> | undefined;
  let revision = 0;
  const others = atom<readonly Presence[]>([]);
  let connected = refused === undefined;
  let receiving = false;

  const view: DocView = {
    get ids() {
      return store.get(ids);
    },
    blocks: {
      get(id) {
        const block = blocks.get(id);
        return block === undefined ? undefined : store.get(block);
      },
    },
    parentOf: (id) => parents.get(id),
  };

  function write(change: Change, input: Op, reverse: Op) {
    for (const [id, parent] of relinked(view, change)) {
      if (parent === undefined) parents.delete(id);
      else parents.set(id, parent);
    }
    for (const block of change.put) {
      const existing = blocks.get(block.id) ?? retired.get(input);
      if (existing === undefined) blocks.set(block.id, atom(block));
      else {
        store.set(existing, block);
        blocks.set(block.id, existing);
      }
    }
    if (change.ids !== undefined) store.set(ids, change.ids);
    for (const id of change.drop) {
      const dropped = blocks.get(id);
      if (dropped !== undefined) retired.set(reverse, dropped);
      blocks.delete(id);
    }
  }

  function commit(inputs: readonly Op[], recorded?: readonly Op[]) {
    return written(inputs, planAll(view, inputs, registry), recorded);
  }

  function written(inputs: readonly Op[], planned: readonly Planned[], recorded?: readonly Op[]) {
    const inverses = recorded ?? planned.map((each) => each.inverse);
    planned.forEach(({ change, op }, index) => {
      write(change, inputs[index] ?? op, inverses[index]);
    });
    if (planned.length > 0) {
      revision += 1;
      if (store.get(saveState) === 'saved') store.set(saveState, 'idle');
    }
    follow(planned);
    return planned;
  }

  function follow(planned: readonly Planned[]) {
    const before = store.get(others);
    if (before.length === 0) return;
    const ops = lowered(planned);
    const after = before.flatMap((each) => presenceAfter(ops, each, registry) ?? []);
    if (after.length !== before.length || after.some((each, i) => each !== before[i])) {
      store.set(others, after);
    }
  }

  function travel(move: typeof undo): boolean {
    const moved = move(history);
    if (moved === undefined) return false;
    commit(moved.ops, moved.inverses);
    history = moved.history;
    store.set(selection, moved.selection);
    return true;
  }

  function step(
    inputs: readonly Op[],
    after: Selection,
    planned = planAll(view, inputs, registry, options.newId),
  ) {
    const before = store.get(selection);
    written(inputs, planned);
    if (collab !== undefined) {
      collab.send(lowered(planned));
      return;
    }
    const ops = planned.map((each) => each.op);
    const inverses = planned.map((each) => each.inverse);
    history = record(history, { ops, inverses, before, after }, options.now());
  }

  function receive(ops: readonly RemoteOp[]) {
    receiving = true;
    try {
      applyRemote(ops);
    } finally {
      receiving = false;
    }
  }

  function applyRemote(ops: readonly RemoteOp[]) {
    for (const op of ops) {
      if ('blockId' in op && view.blocks.get(op.blockId) === undefined) continue;
      const near = op.kind === 'removeBlock' ? neighbours(view, op.blockId) : [];
      try {
        commit([op]);
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        console.error(error);
        continue;
      }
      store.set(selection, remapped(view, store.get(selection), op, near, registry));
    }
  }

  const undoing = () => connected && (collab === undefined ? travel(undo) : collab.undo());
  const redoing = () => connected && (collab === undefined ? travel(redo) : collab.redo());

  function dispatch(...inputs: Op[]) {
    if (connected) step(inputs, store.get(selection));
  }

  function started(text: string, marks: readonly Mark[], blockId: BlockId): Result {
    const block: Block = { id: blockId, type: 'paragraph', props: {}, fields: { text: '' } };
    const plain = { kind: 'insertText', blockId, field: 'text', offset: 0, text } as const;
    const typed = marks.length > 0 ? { ...plain, marks } : plain;
    const end = text.length;
    return {
      ops: [{ kind: 'insertBlock', block, parent: null, index: 0 }, typed],
      selection: { kind: 'text', blockId, field: 'text', from: end, to: end },
    };
  }

  function shapeOf(type: string): Shape | undefined {
    const component = registry.components.get(type);
    return component && { fields: component.fields, slots: component.slots ?? [] };
  }

  function resolved<C extends keyof Commands>(name: C, args: Commands[C], newId: () => BlockId) {
    if (name === 'insertText' && view.ids.length === 0 && 'text' in args) {
      const { text, marks = [] } = args;
      return typeof text === 'string' && text !== '' ? started(text, marks, newId()) : undefined;
    }
    const context = { doc: view, selection: store.get(selection), newId, shapeOf };
    return run(handlers, name, context, args);
  }

  function pasted(text: string, newId: () => BlockId): Result {
    const at = store.get(selection);
    if (
      at.kind !== 'text' ||
      at.field !== 'text' ||
      !text.includes('\n') ||
      text.length > maxText
    ) {
      return undefined;
    }
    const place = placeOf(view, at.blockId);
    const paragraph = view.blocks.get(at.blockId);
    if (place === undefined || paragraph?.type !== 'paragraph') return undefined;
    const { parent, index } = place;
    const length = (paragraph.fields.text ?? '').length;
    for (const { blocks } of imports) {
      const read = blocks(text, newId);
      const last = read?.at(-1);
      if (read === undefined || last === undefined) continue;
      if (at.from === 0 && at.to === length) {
        const removed: Op = { kind: 'removeBlock', blockId: at.blockId };
        return {
          ops: [...inserted(read, parent, index + 1), removed],
          selection: caretAtEndOf(last),
        };
      }
      if (at.from === 0) {
        return {
          ops: [...cleared(at), ...inserted(read, parent, index)],
          selection: caret(at.blockId, 'text', 0),
        };
      }
      if (at.to === length) {
        return {
          ops: [...cleared(at), ...inserted(read, parent, index + 1)],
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
        ops: [...cleared(at), split, ...inserted(read, parent, index + 1)],
        selection: caret(tail, 'text', 0),
      };
    }
    return undefined;
  }

  function accepted(ops: readonly Op[], newId: () => BlockId): Planned[] | undefined {
    try {
      return planAll(view, ops, registry, newId);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return undefined;
    }
  }

  function throwaway(): () => BlockId {
    let next = 0;
    return () => {
      let id: BlockId;
      do {
        id = `can-${next}`;
        next += 1;
      } while (view.blocks.get(id) !== undefined);
      return id;
    };
  }

  function doc(): Doc {
    const order = store.get(ids);
    const all = new Map<BlockId, Block>();
    const visit = (id: BlockId) => {
      const block = view.blocks.get(id);
      if (block === undefined) throw new Error(`block ${id} has no atom`);
      all.set(id, block);
      for (const children of Object.values(block.slots ?? {})) children.forEach(visit);
    };
    order.forEach(visit);
    return { ids: order, blocks: all, sources: initial.sources };
  }

  function persist(): Promise<SaveOutcome> {
    if (pending !== undefined) return pending;
    if (refused !== undefined) return Promise.resolve(refused);
    if (saving === undefined) return Promise.reject(new Error('the editor has no onSave'));
    const document = toStored(doc());
    const checked = fromStored(document, registry, unused);
    if (!checked.ok) {
      store.set(saveState, { refused: checked, readOnly: false });
      return Promise.resolve(checked);
    }
    store.set(saveState, 'saving');
    const { onSave, version } = saving;
    const saved = revision;
    pending = Promise.resolve()
      .then(() => onSave(document, version))
      .then(
        (stored) => {
          if (!stored.ok) store.set(saveState, 'stale');
          else {
            saving = { onSave, version: stored.version };
            store.set(saveState, revision === saved ? 'saved' : 'idle');
          }
          return stored;
        },
        (error: unknown) => {
          store.set(saveState, 'failed');
          throw error;
        },
      )
      .finally(() => {
        pending = undefined;
      });
    return pending;
  }

  function applied(result: NonNullable<Result>, planned: Planned[]) {
    if (result.ops.length > 0) step(result.ops, result.selection ?? store.get(selection), planned);
    if (result.selection !== undefined) store.set(selection, result.selection);
  }

  function command<C extends keyof Commands>(name: C, args: Commands[C]): boolean {
    if (!connected) return false;
    const result = resolved(name, args, options.newId);
    if (result === undefined) {
      if (name === 'undo') return undoing();
      return name === 'redo' && redoing();
    }
    const planned = result.ops.length === 0 ? [] : accepted(result.ops, options.newId);
    if (planned === undefined) return false;
    applied(result, planned);
    return true;
  }

  const first = view.blocks.get(view.ids[0] ?? '');
  if (first !== undefined) store.set(selection, caretIn(view, first));
  const unsubscribe = collab?.onRemote(receive);

  return {
    store,
    ids,
    blocks,
    selection,
    view,
    dispatch,
    command,
    paste(text) {
      if (!connected) return false;
      const result = pasted(text, options.newId);
      const planned = result && accepted(result.ops, options.newId);
      if (result === undefined || planned === undefined) return command('insertText', { text });
      applied(result, planned);
      return true;
    },
    can(name, args) {
      if (!connected) return false;
      const newId = throwaway();
      const result = resolved(name, args, newId);
      return (
        result !== undefined &&
        (result.ops.length === 0 || accepted(result.ops, newId) !== undefined)
      );
    },
    undo: undoing,
    redo: redoing,
    doc,
    saveState,
    save: persist,
    get receiving() {
      return receiving;
    },
    others,
    setPresence(next) {
      store.set(others, next);
    },
    presence: (blockId) =>
      selectAtom(
        others,
        (all) => all.filter((each) => each.blockId === blockId),
        (a, b) => a.length === b.length && a.every((each, i) => each === b[i]),
      ),
    disconnect() {
      unsubscribe?.();
      connected = false;
    },
  };
}
