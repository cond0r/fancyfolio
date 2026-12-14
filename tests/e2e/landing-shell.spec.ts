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

test('/ shows the document until the editor chunk arrives, then the editor takes over', async ({
  page,
}) => {
  const { holding, release } = await holdEditorChunk(page);
  await page.goto('/', { waitUntil: 'commit' });
  await holding;
  await frame(page);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(page.getByRole('status', loading)).toHaveCount(0);
  await expect(page.getByLabel('Import .md')).toBeDisabled();
  release();
  await expect(page.locator('[data-ff-editor] [data-field]').first()).toHaveText(title);
  await expect(page.locator('[data-ff-preview]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Export .md' })).toBeEnabled();
  await expect(page.getByLabel('Import .md')).toBeEnabled();
});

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
  await page.goto('/');
  const alert = page.getByRole('alert').filter({ hasText: 'The editor could not load' });
  await expect(alert).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  failing = false;
  await alert.getByRole('button', { name: 'Retry' }).click();
  await expect(page.locator('[data-ff-editor] [data-field]').first()).toHaveText(title);
  await expect(alert).toHaveCount(0);
});

const fields = (page: Page) => page.locator('[data-ff-editor] [data-field]');
const markdownFile = (markdown: string) => ({
  name: 'notes.md',
  mimeType: 'text/markdown',
  buffer: Buffer.from(markdown),
});

test('Share seeds the room with the current document and copies its link; other tabs stay local', async ({
  context,
  page,
  baseURL,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const other = await context.newPage();
  for (const tab of [page, other]) {
    await tab.goto('/');
    await expect(fields(tab)).toHaveCount(9);
  }
  const fixture = await fields(page).allTextContents();
  const shared = [...fixture, 'Shared', 'One paragraph.'];
  await page.getByLabel('Import .md').setInputFiles(markdownFile('# Shared\n\nOne paragraph.\n'));
  await expect(fields(page)).toHaveText(shared);
  await page.getByRole('button', { name: 'Copy share link' }).click();
  await expect(page.getByRole('button', { name: 'Link copied' })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(new RegExp(`^${baseURL}/\\?room=[0-9a-f-]{36}$`));
  await other.getByLabel('Import .md').setInputFiles(markdownFile('# Local\n'));
  await expect(fields(other)).toHaveText([...fixture, 'Local']);
  for (const [tab, url] of [
    [page, '/'],
    [other, link],
  ] as const) {
    await tab.goto(url);
    await expect(fields(tab)).toHaveText(shared);
    await expect(tab.getByLabel('Import .md')).toBeDisabled();
  }
});

test('Share keeps the document on screen, locked, while the room joins, then saves in the room', async ({
  context,
  page,
}) => {
  await context.grantPermissions(['clipboard-write']);
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let held!: () => void;
  const holding = new Promise<void>((resolve) => (held = resolve));
  await page.route('**/api/v1/rooms/seed', async (route) => {
    held();
    await released;
    await route.continue();
  });
  await page.goto('/');
  await expect(fields(page)).toHaveCount(9);
  await fields(page).first().click();
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.getByRole('status')).toHaveText('Saved');
  await page.getByRole('button', { name: 'Copy share link' }).click();
  await holding;
  await frame(page);
  await expect(page.getByRole('status', loading)).toHaveCount(0);
  await expect(page.locator('[inert] [data-field]').first()).toHaveText(title);
  await expect(page.getByRole('button', { name: 'Copy share link' })).toBeDisabled();
  release();
  await expect(page.getByRole('button', { name: 'Link copied' })).toBeVisible();
  await expect(page.locator('[inert] [data-field]')).toHaveCount(0);
  await fields(page).first().click();
  await page.keyboard.type('Shared ');
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.getByRole('status')).toHaveText('Saved');
  await expect(page.getByTestId('saved')).toContainText('Shared ');
});

test('a refused room seed keeps the shared document local and remembers no room', async ({
  context,
  page,
}) => {
  await context.grantPermissions(['clipboard-write']);
  await page.route('**/api/v1/rooms/seed', (route) => route.fulfill({ status: 400 }));
  await page.goto('/');
  await expect(fields(page)).toHaveCount(9);
  const kept = [...(await fields(page).allTextContents()), 'Kept'];
  await page.getByLabel('Import .md').setInputFiles(markdownFile('# Kept\n'));
  await expect(fields(page)).toHaveText(kept);
  const refused = page.waitForResponse('**/api/v1/rooms/seed');
  await page.getByRole('button', { name: 'Copy share link' }).click();
  await refused;
  await expect(page.getByRole('alert').filter({ hasText: 'could not be shared' })).toHaveText(
    'This document could not be shared.',
  );
  await expect(fields(page)).toHaveText(kept);
  await expect(page.getByLabel('Import .md')).toBeEnabled();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});
