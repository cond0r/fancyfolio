import { expect, type Page, test } from '@playwright/test';

const fields = (page: Page) => page.locator('[data-ff-editor] [data-field]');
const textbox = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const end = '[store hours](https://example.com).\n\n';

for (const width of [1280, 390]) {
  test.describe(`at ${width} px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('"+" inserts an image that uploads, takes a caption and alt text and saves', {
      tag: '@engine',
    }, async ({ page }) => {
      await page.goto('/');
      await expect(fields(page)).toHaveCount(9);
      await page.waitForLoadState('networkidle');
      await fields(page).nth(8).locator('xpath=ancestor::*[@data-block-id][1]').hover();
      await page.locator('[data-ff-insert]').click();
      await page.getByRole('menuitem', { name: 'Image', exact: true }).click();
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: 'Choose image' }).press('Enter');
      await (await chooser).setFiles({
        name: 'shot.webp',
        mimeType: 'image/webp',
        buffer: Buffer.from('RIFF'),
      });
      const shown = page.locator('[data-ff-editor] img');
      await expect(shown).toHaveAttribute('src', '/playground/sample.webp');
      await expect
        .poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBe(320);
      await expect(textbox(page, 'Caption')).toBeFocused();
      await textbox(page, 'Caption').click();
      await page.keyboard.type('caption');
      await textbox(page, 'Alt text').click();
      await page.keyboard.type('alt');
      await page.keyboard.press('ControlOrMeta+s');
      await expect
        .poll(() => page.getByTestId('saved').textContent())
        .toContain(`${end}![alt](/playground/sample.webp "caption")\n`);
    });
  });
}
