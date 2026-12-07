import { expect, type Page, test } from '@playwright/test';

const title = 'Field notes from Larkspur Outfitters';
const fields = (page: Page) => page.locator('[data-ff-editor] [data-field]');
const handle = (page: Page) => page.locator('[data-ff-handle]');
const panel = (page: Page) => page.getByRole('dialog', { name: 'Block settings' });
const level = (page: Page) => panel(page).getByLabel('Level');

async function open(page: Page, url: string) {
  await page.goto(url);
  await expect(fields(page)).toHaveCount(9);
  await page.waitForLoadState('networkidle');
}

async function settingsOf(page: Page, index: number) {
  await fields(page).nth(index).hover();
  await handle(page).click();
  await page.getByRole('menuitem', { name: 'Settings', exact: true }).click();
  await expect(level(page)).toBeFocused();
}

test('a heading level set in the panel renders, undoes, and Escape returns to the handle', async ({
  page,
}) => {
  await open(page, '/playground');
  await settingsOf(page, 0);
  await level(page).selectOption({ label: 'Heading 3' });
  await expect(page.locator('[data-ff-editor] h3')).toHaveText(title);
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await expect(handle(page)).toBeFocused();
  await expect(handle(page)).toHaveAccessibleName(/, 1 of 8$/);
  await fields(page).nth(0).click();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('[data-ff-editor] h1')).toHaveText(title);
});

test('a level set in another browser updates the open panel', async ({ browser, baseURL }) => {
  const room = crypto.randomUUID();
  const contexts = [await browser.newContext({ baseURL }), await browser.newContext({ baseURL })];
  const [a, b] = await Promise.all(contexts.map((context) => context.newPage()));
  if (a === undefined || b === undefined) throw new Error('the peers have no pages');
  for (const page of [a, b]) await open(page, `/playground?room=${room}`);
  await settingsOf(a, 0);
  await settingsOf(b, 0);
  await level(b).selectOption({ label: 'Heading 2' });
  await expect(level(a).locator('option:checked')).toHaveText('Heading 2');
  await expect(a.locator('[data-ff-editor] h2').first()).toHaveText(title);
  await Promise.all(contexts.map((context) => context.close()));
});
