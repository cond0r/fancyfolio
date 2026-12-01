import { noProps } from './model.ts';
import type { Component, NoProps } from './types.ts';

export const divider: Component<'divider', NoProps, never> = {
  name: 'divider',
  props: noProps,
  fields: [],
  labels: {},
};
