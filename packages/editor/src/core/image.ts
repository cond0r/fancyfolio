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
    markdown: {
      match: 'image',
      read(node) {
        const [only, ...rest] = node.type === 'paragraph' ? node.children : [];
        if (safeSrc === undefined || only?.type !== 'image' || rest.length > 0) return undefined;
        return {
          props: { src: only.url },
          fields: { caption: only.title ?? '', alt: only.alt ?? '' },
        };
      },
      write({ props: { src }, fields: { caption, alt } }) {
        if (src === '' && caption === '' && alt === '') return { type: 'paragraph', children: [] };
        const title = caption === '' ? null : caption;
        return { type: 'paragraph', children: [{ type: 'image', url: src, alt, title }] };
      },
    },
  };
}
