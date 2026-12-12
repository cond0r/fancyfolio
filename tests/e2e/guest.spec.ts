import { expect, type Page, test } from '@playwright/test';

const fields = (page: Page) => page.locator('[data-ff-editor] [data-field]');
const title = 'Field notes from Larkspur Outfitters';

test('each browser keeps its own landing page document and shares it by link', async ({
  browser,
  baseURL,
}) => {
  const permissions = ['clipboard-read', 'clipboard-write'];
  const contexts = [
    await browser.newContext({ baseURL, permissions }),
    await browser.newContext({ baseURL, permissions }),
  ];
  const [a, b] = await Promise.all(contexts.map((context) => context.newPage()));
  if (a === undefined || b === undefined) throw new Error('the guests have no pages');
  for (const page of [a, b]) {
    await page.goto('/');
    await expect(fields(page).first()).toHaveText(title);
  }

  await fields(a)
    .first()
    .click({ position: { x: 1, y: 4 } });
  await a.keyboard.press('Home');
  await a.keyboard.type('A: ');
  await a.getByRole('button', { name: 'Copy share link' }).click();
  await expect(a.getByRole('button', { name: 'Link copied' })).toBeVisible();
  const link = await a.evaluate(() => navigator.clipboard.readText());
  expect(new URL(link).searchParams.get('room')).toMatch(/^[0-9a-f-]{36}$/);

  await expect(fields(b).first()).toHaveText(title);
  await b.goto(link);
  await expect(fields(b).first()).toHaveText(`A: ${title}`);
  await a.reload();
  await expect(fields(a).first()).toHaveText(`A: ${title}`);
  await b.goto('/');
  await expect(fields(b).first()).toHaveText(title);
  await Promise.all(contexts.map((context) => context.close()));
});
