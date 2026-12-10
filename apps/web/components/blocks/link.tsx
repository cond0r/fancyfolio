import type { ReactNode } from 'react';
import { safeHref } from '../../lib/safe-href.ts';

export function LinkView({ href, children }: { href?: string | null; children: ReactNode }) {
  const safe = safeHref(href);
  if (safe === null) return children;
  return (
    <a href={safe} rel="nofollow ugc" className="underline underline-offset-2">
      {children}
    </a>
  );
}
