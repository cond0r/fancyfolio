import type { ReactNode } from 'react';
import type { AnyComponent, Refused, SafeHref } from '../core/types.ts';
import type { HostViews } from '../react/types.ts';

export type RenderOptions<P extends readonly AnyComponent[]> = {
  readonly components: P;
  readonly views: HostViews<P>;
  readonly safeHref: SafeHref;
};

export type Rendered = {
  readonly body: ReactNode;
  readonly refused: Refused | undefined;
};
