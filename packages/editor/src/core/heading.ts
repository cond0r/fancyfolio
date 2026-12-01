import { hasKeys, schema } from './model.ts';
import type { Component, HeadingLevel, HeadingProps } from './types.ts';

function isLevel(level: unknown): level is HeadingLevel {
  return typeof level === 'number' && Number.isInteger(level) && level >= 1 && level <= 6;
}

export const heading: Component<'heading', HeadingProps, 'text'> = {
  name: 'heading',
  props: schema(
    (value): value is HeadingProps =>
      hasKeys(value, ['level']) && isLevel(Reflect.get(value, 'level')),
  ),
  fields: ['text'],
  labels: { text: 'Heading' },
  marks: ['text'],
};
