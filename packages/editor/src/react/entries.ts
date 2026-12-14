import { childrenOf, placeOf } from '../core/tree.ts';
import type { Block, BlockId, Commands, Editor, Registered } from '../core/types.ts';
import { deleteBlock } from '../dom/field.ts';
import { place } from '../dom/selection.ts';
import { iconOf, iconPaths } from './icon-paths.ts';
import type { Entry, Insertion, Look } from './types.ts';

export const sameKind = (item: Insertion, block: Block) =>
  item.type === block.type && JSON.stringify(item.props) === JSON.stringify(block.props);

function caretInFill(editor: Editor, blockId: BlockId) {
  const { store, view } = editor;
  const [fill] = childrenOf(view, blockId) ?? [];
  const block = fill === undefined ? undefined : view.blocks.get(fill);
  const [field] = Object.keys(block?.fields ?? {});
  if (store.get(editor.selection).kind !== 'blocks' || block === undefined || field === undefined) {
    return;
  }
  store.set(editor.selection, { kind: 'text', blockId: block.id, field, from: 0, to: 0 });
}

export function entry<C extends Exclude<keyof Commands, 'undo' | 'redo'>>(
  editor: Editor,
  look: Look,
  name: C,
  argsOf: (blockId: BlockId) => Commands[C] | undefined,
): Entry {
  return {
    ...look,
    can(blockId) {
      const args = argsOf(blockId);
      return args !== undefined && editor.can(name, args);
    },
    run(root, blockId) {
      const args = argsOf(blockId);
      if (args === undefined || !editor.command(name, args)) return;
      if (name === 'turnInto') caretInFill(editor, blockId);
      place(root, editor.store.get(editor.selection));
    },
  };
}

export function entriesOf(
  editor: Editor,
  insert: readonly Insertion[],
  components: ReadonlyMap<string, Registered>,
  openSettings: (blockId: BlockId) => void,
) {
  const configurable = (blockId: BlockId) => {
    const state = editor.store.get(editor.saveState);
    const type = editor.view.blocks.get(blockId)?.type;
    const settings = components.get(type ?? '')?.settings?.length ?? 0;
    return !(typeof state === 'object' && state.readOnly) && settings > 0;
  };
  const moving =
    (direction: -1 | 1) =>
    (blockId: BlockId): Commands['moveBlockTo'] | undefined => {
      const at = placeOf(editor.view, blockId);
      const target =
        at === undefined ? undefined : (at.list[at.index + direction] ?? at.parent?.blockId);
      return target === undefined
        ? undefined
        : { blockId, target, side: direction < 0 ? 'before' : 'after' };
    };
  return {
    kinds: insert.map((kind) =>
      entry(editor, { label: kind.label, iconPath: iconOf(kind), kind }, 'turnInto', (blockId) => ({
        blockId,
        type: kind.type,
        props: kind.props,
        replace: false,
      })),
    ),
    actions: [
      {
        label: 'Settings',
        iconPath: iconPaths.cog,
        can: configurable,
        run: (_: HTMLElement, blockId: BlockId) => openSettings(blockId),
      },
      entry(
        editor,
        { label: 'Duplicate', iconPath: iconPaths.duplicate },
        'duplicateBlock',
        (blockId) => ({ blockId }),
      ),
      entry(editor, { label: 'Move up', iconPath: iconPaths.up }, 'moveBlockTo', moving(-1)),
      entry(editor, { label: 'Move down', iconPath: iconPaths.down }, 'moveBlockTo', moving(1)),
      {
        label: 'Delete',
        iconPath: iconPaths.delete,
        hint: 'Del',
        danger: true as const,
        can: () => true,
        run: (root: HTMLElement, blockId: BlockId) => deleteBlock(root, editor, blockId),
      },
    ],
    inserts: insert.map((kind) =>
      entry(
        editor,
        { label: kind.label, iconPath: iconOf(kind) },
        'insertBlockAfter',
        (blockId) => ({ blockId, type: kind.type, props: kind.props }),
      ),
    ),
  };
}
