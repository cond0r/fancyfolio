import { expect, type Locator, type Page, test } from '@playwright/test';

const fields = (page: Page) => page.locator('[data-ff-editor] [data-field]');
const items = (page: Page) => page.getByRole('textbox', { name: 'List item', exact: true });
const calloutFields = (page: Page) => page.locator('[data-ff-editor] aside [data-field]');
const blockOf = (inner: Locator) => inner.locator('xpath=ancestor::*[@data-block-id][1]');
const option = (page: Page, name: string) => page.getByRole('option', { name, exact: true });
const end = '[store hours](https://example.com).\n\n';

async function open(page: Page) {
  await page.goto('/');
  await expect(fields(page)).toHaveCount(9);
  await page.waitForLoadState('networkidle');
}

async function insertBelow(page: Page, index: number, name: string) {
  await blockOf(fields(page).nth(index)).hover();
  await page.locator('[data-ff-insert]').click();
  await page.getByRole('menuitem', { name, exact: true }).click();
}

async function savedTail(page: Page, tail: string) {
  await page.keyboard.press('ControlOrMeta+s');
  await expect.poll(() => page.getByTestId('saved').textContent()).toContain(`${end}${tail}`);
}

async function drag(page: Page, block: Locator, over: Locator) {
  await block.hover();
  const id = await block.getAttribute('data-block-id');
  await expect(page.locator('[data-ff-chrome]')).toHaveAttribute('data-ff-target', id ?? '');
  const box = await page.locator('[data-ff-grip]').boundingBox();
  const target = await over.boundingBox();
  if (box === null || target === null) throw new Error('the drag has no box');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + 10, target.y + target.height * 0.75, { steps: 5 });
  await page.mouse.up();
}

for (const width of [1280, 390]) {
  test.describe(`at ${width} px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('"+" and "/" make both kinds; Enter, Tab and Backspace edit them', async ({ page }) => {
      await open(page);
      await insertBelow(page, 8, 'Numbered list');
      await page.keyboard.type('Plan');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Tab');
      await page.keyboard.type('Ship');
      await page.keyboard.press('Enter');
      await page.keyboard.type('Test');
      await page.keyboard.press('Home');
      await page.keyboard.press('Backspace');
      await page.keyboard.press('End');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      await page.keyboard.type('/bul');
      await expect(option(page, 'Bulleted list')).toBeVisible();
      await page.keyboard.press('Enter');
      await page.keyboard.type('Done');
      await savedTail(page, '1. Plan\n   1. Ship\n2. Test\n\n- Done\n');
    });

    test('Tab where the depth cannot change keeps the focus order', { tag: '@engine' }, async ({
      page,
    }) => {
      await open(page);
      await insertBelow(page, 8, 'Bulleted list');
      await page.keyboard.type('One');
      await expect(items(page)).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(items(page)).not.toBeFocused();
      await items(page).click();
      await savedTail(page, '- One\n');
    });
  });
}

test('a numbered item drags into a callout and back out', async ({ page }) => {
  await open(page);
  const texts = await fields(page).allTextContents();
  await insertBelow(page, 8, 'Numbered list');
  await page.keyboard.type('One');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Two');
  await drag(page, blockOf(items(page).nth(1)), blockOf(fields(page).nth(7)));
  await expect(calloutFields(page)).toHaveText([texts[7] ?? '', 'Two']);
  await drag(page, blockOf(calloutFields(page).nth(1)), blockOf(items(page).last()));
  await expect(calloutFields(page)).toHaveText([texts[7] ?? '']);
  await items(page).nth(1).click();
  await savedTail(page, '1. One\n2. Two\n');
});
