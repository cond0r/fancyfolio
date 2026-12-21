'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { claimSubdomain } from './actions.ts';

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded bg-neutral-900 px-4 py-2 text-white disabled:opacity-50"
    >
      Create my site
    </button>
  );
}

export function OnboardingForm({ suffix }: { suffix: string }) {
  const [state, action] = useActionState(claimSubdomain, { error: null, subdomain: '' });
  return (
    <form action={action} className="flex w-full flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm">
        Subdomain
        <span className="flex items-center gap-1">
          <input
            name="subdomain"
            defaultValue={state.subdomain}
            required
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className="min-w-0 flex-1 rounded border border-neutral-300 px-3 py-2 text-base"
          />
          <span className="text-neutral-500">{suffix}</span>
        </span>
      </label>
      {state.error !== null && (
        <p role="alert" className="text-sm text-red-700">
          {state.error}
        </p>
      )}
      <Submit />
    </form>
  );
}
