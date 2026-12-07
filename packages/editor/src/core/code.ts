import { caret, cleared, paragraphAfter } from './commands.ts';
import { noProps } from './model.ts';
import type { Component, NoProps } from './types.ts';

export const code: Component<'code', NoProps, 'language' | 'text'> = {
  name: 'code',
  props: noProps,
  fields: ['language', 'text'],
  labels: { language: 'Code language', text: 'Code' },
  accepts: { language: (text) => /^[A-Za-z0-9_+#.-]{0,32}$/.test(text) },
  settings: [{ field: 'language', label: 'Language' }],
  commands: {
    insertBreak(context) {
      const { doc, selection } = context;
      if (selection.kind !== 'text' || selection.field !== 'text') return undefined;
      const { blockId, field, from, to } = selection;
      const block = doc.blocks.get(blockId);
      if (block?.type !== 'code') return undefined;
      const text = block.fields.text ?? '';
      const below = to === text.length && text.endsWith('\n') && paragraphAfter(context, blockId);
      if (from === to && below) {
        return {
          ops: [{ kind: 'deleteText', blockId, field, from: to - 1, to }, ...below.ops],
          selection: below.selection,
        };
      }
      return {
        ops: [
          ...cleared(selection),
          { kind: 'insertText', blockId, field, offset: from, text: '\n' },
        ],
        selection: caret(blockId, field, from + 1),
      };
    },
  },
};
