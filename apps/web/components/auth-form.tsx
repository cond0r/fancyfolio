'use client';

import { type FormEvent, useState, useSyncExternalStore } from 'react';
import { type AuthMode, authMessage, safeNext } from '@/lib/auth.ts';

const field = 'rounded border border-neutral-300 px-3 py-2 text-base';
const label = 'flex flex-col gap-1 text-sm';

async function post(path: string, body: Record<string, string>): Promise<number> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    return response.status;
  } catch {
    return 0;
  }
}

const unchanging = () => () => undefined;
// Without autocomplete="off", Firefox restores the enabled button on reload, before the script runs.
const notRestored = { autoComplete: 'off' };

export function AuthForm({ mode }: { mode: AuthMode }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const hydrated = useSyncExternalStore(
    unchanging,
    () => true,
    () => false,
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email'));
    const password = String(form.get('password'));
    setPending(true);
    setError(null);
    const name = String(form.get('name'));
    const signedUp =
      mode === 'sign-up' ? await post('/api/auth/sign-up/email', { name, email, password }) : 200;
    const status =
      signedUp === 200 ? await post('/api/auth/sign-in/email', { email, password }) : signedUp;
    if (status !== 200) {
      setError(authMessage(mode, status));
      setPending(false);
      return;
    }
    const next = new URLSearchParams(window.location.search).get('next');
    window.location.assign(mode === 'sign-up' ? '/onboarding' : safeNext(next));
  }

  return (
    <form method="post" onSubmit={submit} className="flex w-full flex-col gap-4">
      {mode === 'sign-up' && (
        <label className={label}>
          Name
          <input name="name" required maxLength={80} autoComplete="name" className={field} />
        </label>
      )}
      <label className={label}>
        Email
        <input
          type="email"
          name="email"
          required
          maxLength={254}
          autoComplete="email"
          className={field}
        />
      </label>
      <label className={label}>
        Password
        <input
          type="password"
          name="password"
          required
          minLength={8}
          maxLength={128}
          autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
          className={field}
        />
      </label>
      {error !== null && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button
        type="submit"
        {...notRestored}
        disabled={!hydrated || pending}
        className="rounded bg-neutral-900 px-4 py-2 text-white disabled:opacity-50"
      >
        {mode === 'sign-up' ? 'Create account' : 'Sign in'}
      </button>
    </form>
  );
}
