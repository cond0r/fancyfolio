import { createElement, Fragment, type ReactNode } from 'react';
import { markData, markRuns, markTags } from '../core/marks.ts';
import type { Mark, MarkRun, SafeHref } from '../core/types.ts';

function nodeOf(run: MarkRun | string, safeHref: SafeHref): ReactNode {
  if (typeof run === 'string') return run;
  const { mark } = run;
  const children = run.children.map((child) => nodeOf(child, safeHref));
  if (mark.type !== 'link') return createElement(markTags[mark.type], markData(mark), ...children);
  if (mark.href === undefined || !safeHref(mark.href)) {
    return createElement(Fragment, null, ...children);
  }
  return createElement(
    'a',
    { href: mark.href, rel: 'nofollow ugc', ...markData(mark) },
    ...children,
  );
}

export function renderInline(text: string, marks: readonly Mark[], safeHref: SafeHref): ReactNode {
  const runs = markRuns(text, marks).map((run) => nodeOf(run, safeHref));
  return createElement(Fragment, null, ...runs);
}
