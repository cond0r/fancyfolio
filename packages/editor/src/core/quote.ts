import { noProps } from './model.ts';
import type { Component, NoProps } from './types.ts';

export const quote: Component<'quote', NoProps, never, 'body'> = {
  name: 'quote',
  props: noProps,
  fields: [],
  labels: {},
  slots: ['body'],
  markdown: {
    match: 'blockquote',
    read(node) {
      if (node.type !== 'blockquote') return undefined;
      const body =
        node.children.length > 0 ? node.children : [{ type: 'paragraph' as const, children: [] }];
      return { props: {}, fields: {}, slots: { body } };
    },
    write: (_block, slots) => ({ type: 'blockquote', children: [...slots.body] }),
  },
};
