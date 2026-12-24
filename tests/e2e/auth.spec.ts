import { expect, type Page, test } from '@playwright/test';
import { owner, signIn } from './sign-in.ts';

const SIGN_IN_FAILED = 'Email or password is incorrect.';
const SIGN_UP_FAILED =
  'This email and password cannot be used to sign up. Sign-up is by invitation.';
const UNAVAILABLE = 'The service is unavailable right now. Try again later.';

async function signUp(page: Page, name: string, email: string, password: string) {
  await page.goto('/sign-up');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
}

function alert(page: Page) {
  return page.getByRole('main').getByRole('alert');
}

function posted(page: Page, path: string) {
  return page.waitForRequest(
    (request) =>
      request.method() === 'POST' && request.url() === `http://localhost:3200/api/auth${path}`,
  );
}

test('an invited sign-up signs in through the app host and opens onboarding', async ({ page }) => {
  const requests = Promise.all([posted(page, '/sign-up/email'), posted(page, '/sign-in/email')]);
  await signUp(page, 'Ada Lovelace', 'ada@invited.example.test', 'ada-e2e-password-1');
  await requests;
  await page.waitForURL('http://localhost:3200/onboarding');
  const me = await page.request.get('/api/v1/me');
  expect(me.status()).toBe(200);
  expect(await me.json()).toEqual({ email: 'ada@invited.example.test', tenant: null });
  const cookies = await page.context().cookies();
  expect(cookies.find(({ name }) => name === 'better-auth.session_token')?.httpOnly).toBe(true);
});

test('an uninvited sign-up shows the fixed text and leaves no session', async ({ page }) => {
  await signUp(page, 'Mallet', 'mallet@example.test', 'mallet-e2e-password-1');
  await expect(alert(page)).toHaveText(SIGN_UP_FAILED);
  expect(new URL(page.url()).pathname).toBe('/sign-up');
  expect((await page.request.get('/api/v1/me')).status()).toBe(401);
  const cookies = await page.context().cookies();
  expect(cookies.map(({ name }) => name)).not.toContain('better-auth.session_token');
});

test('a wrong password and an unknown email show the same text', async ({ page }) => {
  await signIn(page, owner.email, 'wrong-password-1');
  await expect(alert(page)).toHaveText(SIGN_IN_FAILED);
  await signIn(page, 'nobody@example.test', owner.password);
  await expect(alert(page)).toHaveText(SIGN_IN_FAILED);
  expect(new URL(page.url()).pathname).toBe('/sign-in');
});

test.describe('before the page script runs', () => {
  test.use({ javaScriptEnabled: false });

  for (const [path, button] of [
    ['/sign-in', 'Sign in'],
    ['/sign-up', 'Create account'],
  ] as const) {
    test(`${path} keeps the password out of the address`, async ({ page }) => {
      await page.goto(path);
      if (path === '/sign-up') await page.getByLabel('Name').fill('Ada Lovelace');
      await page.getByLabel('Email').fill(owner.email);
      await page.getByLabel('Password').fill(owner.password);
      await page.getByLabel('Password').press('Enter');
      await expect(page.getByRole('button', { name: button })).toBeDisabled();
      expect(page.url()).toBe(`http://localhost:3200${path}`);

      await page.getByRole('button', { name: button }).evaluate((element) => {
        element.removeAttribute('disabled');
      });
      const sent = page.waitForRequest((request) => request.isNavigationRequest());
      await page.getByLabel('Password').press('Enter');
      expect((await sent).url()).toBe(`http://localhost:3200${path}`);
    });
  }
});

test('a refused or failed request shows the unavailable text', async ({ page }) => {
  await page.route('**/api/auth/sign-in/email', (route) => route.fulfill({ status: 503 }));
  await signIn(page, owner.email, owner.password);
  await expect(alert(page)).toHaveText(UNAVAILABLE);
  await page.unroute('**/api/auth/sign-in/email');
  await page.route('**/api/auth/sign-in/email', (route) => route.abort());
  await signIn(page, owner.email, owner.password);
  await expect(alert(page)).toHaveText(UNAVAILABLE);
  await page.unroute('**/api/auth/sign-in/email');
  await page.route('**/api/auth/sign-in/email', () => undefined);
  await page.clock.install();
  const stalled = posted(page, '/sign-in/email');
  await signIn(page, owner.email, owner.password);
  await stalled;
  await page.clock.fastForward(10_000);
  await expect(alert(page)).toHaveText(UNAVAILABLE);
});

test('the auth pages link to each other and write nothing on load', async ({ page }) => {
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') writes.push(request.url());
  });
  await page.goto('/sign-in');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
  await page.getByRole('link', { name: 'Create one' }).click();
  await page.waitForURL('http://localhost:3200/sign-up');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Create your account');
  await page.getByRole('link', { name: 'Sign in' }).click();
  await page.waitForURL('http://localhost:3200/sign-in');
  expect(writes).toEqual([]);
});
