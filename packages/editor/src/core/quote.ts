import { noProps } from './model.ts';
import type { Component, NoProps } from './types.ts';

export const quote: Component<'quote', NoProps, never, 'body'> = {
  name: 'quote',
  props: noProps,
  fields: [],
  labels: {},
  slots: ['body'],
};
