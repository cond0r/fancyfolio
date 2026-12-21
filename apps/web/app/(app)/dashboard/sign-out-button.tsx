'use client';

import { useState } from 'react';

export function SignOutButton() {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setPending(true);
    setFailed(false);
    try {
      const response = await fetch('/api/auth/sign-out', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) {
        window.location.assign('/sign-in');
        return;
      }
    } catch {}
    setFailed(true);
    setPending(false);
  }

  return (
    <>
      <button type="button" onClick={signOut} disabled={pending} className="text-sm underline">
        Sign out
      </button>
      {failed && (
        <p role="alert" className="text-sm text-red-700">
          Could not sign out. Try again.
        </p>
      )}
    </>
  );
}
