import { expect, type Page, test } from '@playwright/test';
import { frame } from './frame.ts';

const title = 'Field notes from Larkspur Outfitters';
const loading = { name: 'Loading the editor' } as const;

async function holdEditorChunk(page: Page) {
  let held!: () => void;
  const holding = new Promise<void>((resolve) => (held = resolve));
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/_next\/static\/chunks\/.*\.js$/, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (body.includes('data-ff-editor')) {
      held();
      await released;
    }
    await route.fulfill({ response, body });
  });
  return { holding, release };
}

test('the prerendered landing page shows the document bar and the document itself', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByRole('toolbar', { name: 'Document' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export .md' })).toBeDisabled();
  await expect(page.getByLabel('Import .md')).toBeAttached();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(page.getByText('3 steps')).toBeVisible();
  await expect(page.locator('[data-ff-preview] mark')).toHaveCSS(
    'background-color',
    'rgb(254, 249, 195)',
  );
  await expect(page.locator('[data-ff-preview] [data-ff-color="blue"]')).toHaveCSS(
    'color',
    'rgb(29, 78, 216)',
  );
  await expect(page.getByRole('status', loading)).toHaveCount(0);
  await expect(page.locator('[data-ff-editor]')).toHaveCount(0);
  await context.close();
});

for (const path of ['/', '/playground']) {
  test(`${path} shows the document until the editor chunk arrives, then the editor takes over`, async ({
    page,
  }) => {
    const { holding, release } = await holdEditorChunk(page);
    await page.goto(path, { waitUntil: 'commit' });
    await holding;
    await frame(page);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole('status', loading)).toHaveCount(0);
    release();
    await expect(page.locator('[data-ff-editor] [data-field]').first()).toHaveText(title);
    await expect(page.locator('[data-ff-preview]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Export .md' })).toBeEnabled();
  });
}

test('a shared room link shows the skeleton while it joins and keeps Import in place, disabled', async ({
  page,
}) => {
  const { holding, release } = await holdEditorChunk(page);
  await page.goto(`/?room=${crypto.randomUUID()}`, { waitUntil: 'commit' });
  await holding;
  await frame(page);
  await expect(page.getByRole('status', loading)).toBeVisible();
  await expect(page.locator('[data-ff-preview]')).toHaveCount(0);
  await expect(page.getByLabel('Import .md')).toBeDisabled();
  release();
});

test('a failed editor chunk keeps the document readable and Retry loads the editor', async ({
  page,
}) => {
  let failing = true;
  await page.route(/\/_next\/static\/chunks\/.*\.js$/, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (failing && body.includes('data-ff-editor')) return route.abort();
    return route.fulfill({ response, body });
  });
  await page.goto('/playground');
  const alert = page.getByRole('alert').filter({ hasText: 'The editor could not load' });
  await expect(alert).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  failing = false;
  await alert.getByRole('button', { name: 'Retry' }).click();
  await expect(page.locator('[data-ff-editor] [data-field]').first()).toHaveText(title);
  await expect(alert).toHaveCount(0);
});
