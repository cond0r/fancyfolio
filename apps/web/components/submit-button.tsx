'use client';

import { useFormStatus } from 'react-dom';

const tones = {
  primary: 'rounded bg-neutral-900 px-4 py-2 text-white disabled:opacity-50',
  danger: 'rounded border border-red-700 px-4 py-2 text-red-700 disabled:opacity-50',
};

export function SubmitButton({
  label,
  pendingLabel,
  tone = 'primary',
}: {
  label: string;
  pendingLabel: string;
  tone?: 'primary' | 'danger';
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={tones[tone]}>
      {pending ? pendingLabel : label}
    </button>
  );
}
