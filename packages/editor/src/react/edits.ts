import { isRecord, jsonOf } from '../core/model.ts';
import type { BlockId, Editor, Json, Op } from '../core/types.ts';

function applied(editor: Editor, ops: readonly Op[]): boolean {
  try {
    editor.dispatch(...ops);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return false;
  }
  return true;
}

export function changeProp(editor: Editor, blockId: BlockId, prop: string, value: Json): boolean {
  const before = editor.view.blocks.get(blockId)?.props;
  const props = isRecord(before) ? jsonOf({ ...before, [prop]: value }) : undefined;
  return props !== undefined && applied(editor, [{ kind: 'setProps', blockId, props }]);
}

export function replaceField(editor: Editor, blockId: BlockId, field: string, text: string) {
  const before = editor.view.blocks.get(blockId)?.fields[field];
  if (before === undefined) return false;
  if (before === text) return true;
  const ops: Op[] = [];
  if (before !== '') ops.push({ kind: 'deleteText', blockId, field, from: 0, to: before.length });
  if (text !== '') ops.push({ kind: 'insertText', blockId, field, offset: 0, text });
  return applied(editor, ops);
}
