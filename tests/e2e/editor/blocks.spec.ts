import { expect, type Page, test } from '@playwright/test';

const fields = (page: Page) => page.locator('[data-ff-editor] [data-field]');
const plus = (page: Page) => page.locator('[data-ff-insert]');
const action = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });
const option = (page: Page, name: string) => page.getByRole('option', { name, exact: true });
const textbox = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const end = '[store hours](https://example.com).\n\n';

async function open(page: Page) {
  await page.goto('/');
  await expect(fields(page)).toHaveCount(9);
  await page.waitForLoadState('networkidle');
}

async function insertBelow(page: Page, index: number, name: string) {
  await fields(page).nth(index).locator('xpath=ancestor::*[@data-block-id][1]').hover();
  await plus(page).click();
  await action(page, name).click();
}

async function slash(page: Page, text: string, name: string) {
  await page.keyboard.type(text);
  await expect(option(page, name)).toBeVisible();
  await page.keyboard.press('Enter');
}

async function savedTail(page: Page, tail: string) {
  await page.keyboard.press('ControlOrMeta+s');
  await expect.poll(() => page.getByTestId('saved').textContent()).toContain(`${end}${tail}`);
}

for (const width of [1280, 390]) {
  test.describe(`at ${width} px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('"+" inserts a divider, a quote and a code block that save as markdown', {
      tag: '@engine',
    }, async ({ page }) => {
      await open(page);
      await insertBelow(page, 8, 'Divider');
      await expect(page.locator('[data-ff-editor] hr')).toHaveCount(1);
      await page.keyboard.type('Below');
      await insertBelow(page, 9, 'Quote');
      await page.keyboard.type('Said so');
      await insertBelow(page, 9, 'Code');
      await expect(textbox(page, 'Code language')).toBeFocused();
      await page.keyboard.type('ts');
      await page.keyboard.press('Enter');
      await page.keyboard.type('<b>x</b>');
      await expect(textbox(page, 'Code')).toHaveText('<b>x</b>');
      await expect(page.locator('[data-ff-editor] pre b')).toHaveCount(0);
      await savedTail(page, '---\n\nBelow\n\n```ts\n<b>x</b>\n```\n\n> Said so\n');
    });

    test('"/" turns paragraphs into a quote, a code block and a divider', {
      tag: '@engine',
    }, async ({ page }) => {
      await open(page);
      const lastLine = await fields(page)
        .nth(8)
        .evaluate((field) => {
          const range = document.createRange();
          range.selectNodeContents(field);
          const line = [...range.getClientRects()].at(-1) ?? field.getBoundingClientRect();
          return { x: line.x + line.width / 2, y: line.y + line.height / 2 };
        });
      await page.mouse.click(lastLine.x, lastLine.y);
      await page.keyboard.press('End');
      await page.keyboard.press('Enter');
      await slash(page, '/quo', 'Quote');
      await page.keyboard.type('Said so');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      await slash(page, '/cod', 'Code');
      await page.keyboard.type('ts');
      await page.keyboard.press('Enter');
      await page.keyboard.type('x');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      await slash(page, '/div', 'Divider');
      await page.keyboard.type('End');
      await savedTail(page, '> Said so\n\n```ts\nx\n```\n\n---\n\nEnd\n');
    });
  });
}
