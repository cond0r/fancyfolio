export type AuthMode = 'sign-in' | 'sign-up';

const ALLOWED_NEXT = /^\/(?:onboarding|dashboard(?:\/[A-Za-z0-9_-]+)*)$/;
const FALLBACK_NEXT = '/dashboard';

const TOO_MANY = 'Too many attempts. Wait a minute and try again.';
const UNAVAILABLE = 'The service is unavailable right now. Try again later.';
const SIGN_IN_FAILED = 'Email or password is incorrect.';
const SIGN_UP_FAILED =
  'This email and password cannot be used to sign up. Sign-up is by invitation.';

export function safeNext(value: string | null): string {
  return value !== null && ALLOWED_NEXT.test(value) ? value : FALLBACK_NEXT;
}

export function authMessage(mode: AuthMode, status: number): string {
  if (status === 429) return TOO_MANY;
  if (status === 0 || status >= 500) return UNAVAILABLE;
  return mode === 'sign-in' ? SIGN_IN_FAILED : SIGN_UP_FAILED;
}
