import { escapedInline, inlineOf, phrasing } from '../markdown/mdast.ts';
import { noProps } from './model.ts';
import { placeOf } from './tree.ts';
import type { BlockId, Component, Context, NoProps, Op, Selection } from './types.ts';

const bullets = new Map([
  ['-', false],
  ['*', false],
  ['1.', true],
]);

const fence = /^```([A-Za-z0-9_+#.-]{0,32})$/;

function caret(blockId: BlockId): Selection {
  return { kind: 'text', blockId, field: 'text', from: 0, to: 0 };
}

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

export const paragraph: Component<'paragraph', NoProps, 'text'> = {
  name: 'paragraph',
  props: noProps,
  fields: ['text'],
  labels: { text: 'Paragraph' },
  marks: ['text'],
  markdown: {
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
  },
  commands: {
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
          selection: caret(block.id),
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
        selection: caret(block.id),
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
          selection: caret(block.id),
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
        selection: caret(id),
      };
    },
  },
};
