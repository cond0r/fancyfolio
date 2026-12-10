import { describe, expect, it } from 'vitest';
import { type AuthMode, authMessage, safeNext } from '@/lib/auth.ts';

const M1 = 'Too many attempts. Wait a minute and try again.';
const M2 = 'The service is unavailable right now. Try again later.';
const M3 = 'Email or password is incorrect.';
const M4 = 'This email and password cannot be used to sign up. Sign-up is by invitation.';

describe('safeNext', () => {
  it.each([
    '/dashboard',
    '/onboarding',
    '/dashboard/profile',
    '/dashboard/experiences/3f6d2a9e-8b1c-4e7a-9d05-6c2b7e1f4a01',
  ])('keeps %j', (value) => {
    expect(safeNext(value)).toBe(value);
  });

  it.each([
    null,
    '',
    '/',
    '//evil.example.test',
    '/\\evil.example.test',
    '/\\/evil.example.test',
    'https://evil.example.test/dashboard',
    'http://ines.localhost:3200/',
    'http://localhost:3200.evil.example.test/',
    '//ines.localhost:3200/dashboard',
    'javascript:alert(1)',
    '/dashboard//evil.example.test',
    '/dashboard/..',
    '/dashboard/%2e%2e',
    '/dashboard/../sign-in',
    '/dashboardx',
    '/dashboard/',
    '/dashboard?x=1',
    '/dashboard#x',
    ' /dashboard',
    '/dashboard\n',
    '/onboarding/x',
    '/sign-in',
    '/sites/ines',
    '/api/v1/me',
    '/DASHBOARD',
  ])('sends %j to /dashboard', (value) => {
    expect(safeNext(value)).toBe('/dashboard');
  });
});

describe('authMessage', () => {
  it.each<[AuthMode, number, string]>([
    ['sign-in', 401, M3],
    ['sign-in', 400, M3],
    ['sign-in', 403, M3],
    ['sign-up', 401, M4],
    ['sign-up', 400, M4],
    ['sign-in', 429, M1],
    ['sign-up', 429, M1],
    ['sign-in', 0, M2],
    ['sign-up', 503, M2],
    ['sign-in', 500, M2],
  ])('%s %i shows the fixed text', (mode, status, text) => {
    expect(authMessage(mode, status)).toBe(text);
  });
});
