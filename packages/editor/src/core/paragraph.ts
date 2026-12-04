import { noProps } from './model.ts';
import type { Component, NoProps } from './types.ts';

export const paragraph: Component<'paragraph', NoProps, 'text'> = {
  name: 'paragraph',
  props: noProps,
  fields: ['text'],
  labels: { text: 'Paragraph' },
  marks: ['text'],
};
