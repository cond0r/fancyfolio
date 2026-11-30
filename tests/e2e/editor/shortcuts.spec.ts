import { expect, type Page, test } from '@playwright/test';

const fields = (page: Page) => page.locator('[data-ff-editor] [data-field]');
const end = '[store hours](https://example.com).\n\n';

test('typed markdown turns paragraphs into items, a quote, code and a divider', async ({
  page,
}) => {
  await page.goto('/playground');
  await expect(fields(page)).toHaveCount(9);
  await page.waitForLoadState('networkidle');
  await fields(page).nth(8).click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('- Step');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('1. Run');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('> Said so');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('```ts');
  await page.keyboard.press('Enter');
  await page.keyboard.type('x');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('---');
  await page.keyboard.press('Enter');
  await page.keyboard.type('End');
  await page.keyboard.press('ControlOrMeta+s');
  await expect
    .poll(() => page.getByTestId('saved').textContent())
    .toContain(`${end}- Step\n\n1. Run\n\n> Said so\n\n\`\`\`ts\nx\n\`\`\`\n\n---\n\nEnd\n`);
});
