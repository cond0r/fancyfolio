import { expect, type Page, test } from '@playwright/test';

const INVALID =
  'Use 3 to 32 lower-case letters, digits and inner hyphens. Some names are reserved.';

async function signUp(page: Page, name: string) {
  await page.goto('/sign-up');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(`${name}@invited.example.test`);
  await page.getByLabel('Password').fill(`${name}-e2e-password-1`);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL('http://localhost:3200/onboarding');
}

async function claim(page: Page, subdomain: string) {
  await page.getByLabel('Subdomain').fill(subdomain);
  const answered = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().endsWith('/onboarding'),
  );
  await page.getByRole('button', { name: 'Create my site' }).click();
  await answered;
}

test('a new user claims a subdomain that renders right after onboarding', async ({ page }) => {
  await page.goto('/onboarding');
  await page.waitForURL('http://localhost:3200/sign-in?next=%2Fonboarding');
  expect((await page.goto('http://lena-site.localhost:3200/'))?.status()).toBe(404);
  await signUp(page, 'lena');
  await page.goto('/dashboard');
  await page.waitForURL('http://localhost:3200/onboarding');

  const alert = page.getByRole('main').getByRole('alert');
  for (const [name, text] of [
    ['admin', INVALID],
    ['noor', 'This subdomain is taken'],
    ['-bad-', INVALID],
  ]) {
    await claim(page, name);
    await expect(alert).toHaveText(text);
    await expect(page.getByLabel('Subdomain')).toHaveValue(name);
  }

  await claim(page, 'lena-site');
  await page.waitForURL('http://localhost:3200/dashboard');
  await expect(page.getByText('lena-site.localhost', { exact: true })).toBeVisible();
  expect((await page.goto('http://lena-site.localhost:3200/'))?.status()).toBe(200);
  await page.goto('/onboarding');
  await page.waitForURL('http://localhost:3200/dashboard');
});

test('a cross-site or anonymous replay of the action creates nothing', async ({
  page,
  request,
}) => {
  await signUp(page, 'kai');
  const kept: Record<string, string> = {};
  let body: Buffer | null = null;
  await page.route('**/onboarding', async (route) => {
    const sent = route.request();
    if (sent.method() !== 'POST' || body !== null) return route.continue();
    const headers = sent.headers();
    for (const name of ['next-action', 'next-router-state-tree', 'content-type', 'accept']) {
      if (headers[name] !== undefined) kept[name] = headers[name];
    }
    body = sent.postDataBuffer();
    await route.abort();
  });
  await page.getByLabel('Subdomain').fill('kai-cross');
  await page.getByRole('button', { name: 'Create my site' }).click();
  await expect.poll(() => body !== null).toBe(true);
  await page.unroute('**/onboarding');
  const data = body ?? Buffer.alloc(0);
  const replay = (origin: string) => ({ headers: { ...kept, origin }, data, maxRedirects: 0 });

  await page.request.post('/onboarding', replay('http://evil.localhost:3200'));
  await request.post('/onboarding', replay('http://localhost:3200'));
  expect((await request.get('/api/v1/sites/kai-cross')).status()).toBe(404);

  await page.request.post('/onboarding', replay('http://localhost:3200'));
  expect((await request.get('/api/v1/sites/kai-cross')).status()).toBe(200);
});
