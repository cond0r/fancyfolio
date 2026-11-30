import { noProps } from './model.ts';
import type { Component, NoProps } from './types.ts';

export const divider: Component<'divider', NoProps, never> = {
  name: 'divider',
  props: noProps,
  fields: [],
  labels: {},
  markdown: {
    match: 'thematicBreak',
    read: (node) => (node.type === 'thematicBreak' ? { props: {}, fields: {} } : undefined),
    write: () => ({ type: 'thematicBreak' }),
  },
};
