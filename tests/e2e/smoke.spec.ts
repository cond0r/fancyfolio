import { expect, type Page, test } from '@playwright/test';

const firstField = (page: Page) => page.locator('[data-ff-editor] [data-field]').first();

test('the landing page is the editor playground', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Fancyfolio');
  await expect(firstField(page)).toHaveText('Field notes from Larkspur Outfitters');
});

test('the landing page logs no console error and serves its icon', async ({ page, request }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(firstField(page)).toHaveText('Field notes from Larkspur Outfitters');
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', /^\/favicon\.ico(\?|$)/);
  const icon = await request.get('/favicon.ico');
  expect(icon.status()).toBe(200);
  expect(icon.headers()['content-type']).toBe('image/x-icon');
  await page.waitForLoadState('networkidle');
  expect(errors).toEqual([]);
});

test('the app host forwards /api/health to the API', async ({ request }) => {
  const res = await request.get('/api/health', { headers: { origin: 'http://localhost:3200' } });
  expect(res.status()).toBe(200);
  expect(res.headers()['cache-control']).toContain('no-store');
  const cookies = res.headersArray().filter((h) => h.name.toLowerCase() === 'set-cookie');
  expect(cookies.map((h) => h.value.split('=')[0])).toEqual([
    '__Secure-ff-probe-a',
    '__Secure-ff-probe-b',
  ]);
  expect(await res.json()).toMatchObject({ ok: true, origin: 'http://localhost:3200' });
});

test('a browser on the app host sends the probe cookies back through the rewrite', async ({
  page,
}) => {
  await page.goto('/api/health');
  const res = await page.goto('/api/health');
  expect(await res?.json()).toMatchObject({
    cookieNames: ['__Secure-ff-probe-a', '__Secure-ff-probe-b'],
  });
});
