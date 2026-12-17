import type { ReactNode } from 'react';

export function PublishedImage({ fields }: { readonly fields: { readonly caption: ReactNode } }) {
  return (
    <figure className="my-6">
      <figcaption className="text-sm text-neutral-600">{fields.caption}</figcaption>
    </figure>
  );
}
