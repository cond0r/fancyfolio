import type { ReactNode } from 'react';

const tones = {
  info: 'border-sky-400 bg-sky-50',
  warning: 'border-amber-400 bg-amber-50',
} as const;

export function Callout({
  props,
  slots,
}: {
  readonly props: { readonly tone: keyof typeof tones };
  readonly slots: { readonly body: ReactNode };
}) {
  return (
    <aside
      className={`my-6 rounded-lg border-l-4 px-4 py-1 [--ff-inset:20px] ${tones[props.tone]}`}
    >
      {slots.body}
    </aside>
  );
}
