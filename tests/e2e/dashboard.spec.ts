import { expect, type Page, test } from '@playwright/test';
import { owner, signIn } from './sign-in.ts';

const dashboard = 'http://localhost:3200/dashboard';
const signInForDashboard = 'http://localhost:3200/sign-in?next=%2Fdashboard';

async function seesAccount(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard');
  await expect(page.getByText(owner.email)).toBeVisible();
  await expect(page.getByText('ines.localhost', { exact: true })).toBeVisible();
}

test('a signed-out visit signs in and comes back to the account, writing nothing on load', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in' }).click();
  await page.waitForURL('http://localhost:3200/sign-in');
  await page.goto('/dashboard');
  await page.waitForURL(signInForDashboard);
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password').fill(owner.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(dashboard);
  await seesAccount(page);

  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') writes.push(request.url());
  });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.reload();
  await seesAccount(page);
  expect(writes).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('hostile callbacks land on the dashboard', async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.waitForURL(dashboard);
  await page.route('**/api/auth/sign-in/email', (route) => route.fulfill({ status: 200 }));
  for (const next of [
    '//evil.example.test',
    '/\\evil.example.test',
    'http://ines.localhost:3200/',
    'https://evil.example.test/dashboard',
  ]) {
    await signIn(page, owner.email, owner.password, next);
    await page.waitForURL(dashboard);
    await seesAccount(page);
  }
});

test('sign out ends the session through the app host', async ({ page }) => {
  await signIn(page, owner.email, owner.password);
  await page.waitForURL(dashboard);
  const signedOut = page.waitForRequest(
    (request) =>
      request.method() === 'POST' && request.url() === 'http://localhost:3200/api/auth/sign-out',
  );
  await page.getByRole('button', { name: 'Sign out' }).click();
  await signedOut;
  await page.waitForURL('http://localhost:3200/sign-in');
  await page.goto('/dashboard');
  await page.waitForURL(signInForDashboard);
  expect((await page.request.get('/api/v1/me')).status()).toBe(401);
});
