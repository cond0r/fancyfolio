import type { ReactNode } from 'react';
import type { code } from '../core/code.ts';
import type { divider } from '../core/divider.ts';
import type { image } from '../core/image.ts';
import type { list } from '../core/list.ts';
import type { quote } from '../core/quote.ts';
import type { AnyComponent, Restored, SafeHref } from '../core/types.ts';
import type { BuiltinViews, Views } from '../react/types.ts';

export type Shipped = readonly [
  typeof list,
  typeof quote,
  typeof code,
  typeof divider,
  ReturnType<typeof image>,
];

export type ShippedViews = BuiltinViews & Partial<Views<Shipped>>;

export type HostViews<P extends readonly AnyComponent[]> = Omit<Views<P>, keyof ShippedViews> &
  ShippedViews;

export type RenderOptions<P extends readonly AnyComponent[]> = {
  readonly components: P;
  readonly views: HostViews<P>;
  readonly safeHref: SafeHref;
};

export type Rendered = {
  readonly body: ReactNode;
  readonly refused: Extract<Restored, { readonly ok: false }> | undefined;
};
