import { caret } from '../core/commands.ts';
import { placeOf } from '../core/tree.ts';
import type { Context, Handlers, ImportAdapter, Op } from '../core/types.ts';
import { fromMarkdown } from './markdown.ts';
import type { ToMarkdown } from './types.ts';

const bullets = new Map([
  ['-', false],
  ['*', false],
  ['1.', true],
]);

const fence = /^```([A-Za-z0-9_+#.-]{0,32})$/;

function typedAt({ doc, selection }: Context) {
  if (selection.kind !== 'text' || selection.field !== 'text') return undefined;
  const block = doc.blocks.get(selection.blockId);
  if (block?.type !== 'paragraph') return undefined;
  const text = block.fields.text ?? '';
  const cut: Op = {
    kind: 'deleteText',
    blockId: block.id,
    field: 'text',
    from: 0,
    to: selection.to,
  };
  return { block, selection, text, cut };
}

const typing: Handlers = {
  insertText(context, { text }) {
    const at = typedAt(context);
    if (at === undefined || text !== ' ') return undefined;
    const { block, cut } = at;
    const trigger = at.text.slice(0, at.selection.from);
    const ordered = bullets.get(trigger);
    if (ordered !== undefined && context.shapeOf('listItem') !== undefined) {
      const props = { ordered, depth: 0 };
      return {
        ops: [cut, { kind: 'setType', blockId: block.id, type: 'listItem', props }],
        selection: caret(block.id, 'text', 0),
      };
    }
    const place = placeOf(context.doc, block.id);
    if (trigger !== '>' || place?.parent !== null || context.shapeOf('quote') === undefined) {
      return undefined;
    }
    const id = context.newId();
    const wrapper = { id, type: 'quote', props: {}, fields: {}, slots: { body: [] } };
    return {
      ops: [
        cut,
        { kind: 'insertBlock', block: wrapper, parent: null, index: place.index },
        { kind: 'moveBlock', blockId: block.id, parent: { blockId: id, slot: 'body' }, index: 0 },
      ],
      selection: caret(block.id, 'text', 0),
    };
  },
  insertBreak(context) {
    const at = typedAt(context);
    if (at === undefined || at.selection.from !== at.text.length) return undefined;
    const { block, cut } = at;
    const language = fence.exec(at.text)?.[1];
    if (language !== undefined && context.shapeOf('code') !== undefined) {
      const named: Op[] =
        language === ''
          ? []
          : [
              {
                kind: 'insertText',
                blockId: block.id,
                field: 'language',
                offset: 0,
                text: language,
              },
            ];
      return {
        ops: [cut, { kind: 'setType', blockId: block.id, type: 'code', props: {} }, ...named],
        selection: caret(block.id, 'text', 0),
      };
    }
    const place = placeOf(context.doc, block.id);
    if (at.text !== '---' || place === undefined || context.shapeOf('divider') === undefined) {
      return undefined;
    }
    const id = context.newId();
    const below = { id, type: 'paragraph', props: {}, fields: { text: '' } };
    return {
      ops: [
        cut,
        { kind: 'setType', blockId: block.id, type: 'divider', props: {} },
        { kind: 'insertBlock', block: below, parent: place.parent, index: place.index + 1 },
      ],
      selection: caret(id, 'text', 0),
    };
  },
};

export function markdownImport(options: ToMarkdown = {}): ImportAdapter {
  return {
    blocks(text, newId) {
      try {
        return [...fromMarkdown(text, { ...options, newId }).blocks.values()];
      } catch (error) {
        if (error instanceof RangeError) return undefined;
        throw error;
      }
    },
    commands: typing,
  };
}
