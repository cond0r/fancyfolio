import { hasKeys, schema } from './model.ts';
import type { Component, ImageProps, SafeSrc } from './types.ts';

export function image({
  safeSrc,
}: {
  readonly safeSrc?: SafeSrc;
}): Component<'image', ImageProps, 'caption' | 'alt'> {
  const isImageProps = (value: unknown): value is ImageProps => {
    if (!hasKeys(value, ['src'])) return false;
    const src = Reflect.get(value, 'src');
    return typeof src === 'string' && (src === '' || safeSrc?.(src) === true);
  };
  return {
    name: 'image',
    props: schema(isImageProps),
    fields: ['caption', 'alt'],
    labels: { caption: 'Caption', alt: 'Alt text' },
    settings: [
      { field: 'alt', label: 'Alt text' },
      { field: 'caption', label: 'Caption' },
    ],
  };
}
