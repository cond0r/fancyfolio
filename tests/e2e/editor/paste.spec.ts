import { expect, type Page, test } from '@playwright/test';

const fields = (page: Page) => page.locator('[data-ff-editor] [data-field]');

test('pasted markdown splits the paragraph into blocks and ignores text/html', async ({ page }) => {
  await page.goto('/playground');
  await expect(fields(page)).toHaveCount(9);
  await page.waitForLoadState('networkidle');
  await fields(page).nth(1).click();
  await page.keyboard.press('Home');
  for (const _ of 'Larkspur') await page.keyboard.press('ArrowRight');
  await page.evaluate(() =>
    document.addEventListener(
      'copy',
      (event) => {
        event.clipboardData?.setData('text/html', '<h2>From HTML</h2>');
        event.clipboardData?.setData('text/plain', '# Title\n\n- a\n- b');
        event.preventDefault();
      },
      { once: true },
    ),
  );
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(fields(page)).toHaveText([
    'Field notes from Larkspur Outfitters',
    'Larkspur',
    'Title',
    'a',
    'b',
    /Outfitters is an invented outdoor shop\.$/,
    ...Array(7).fill(/./),
  ]);
  await expect(page.getByText('From HTML')).toHaveCount(0);
});

test('an imported .md file replaces the document', async ({ page }) => {
  await page.goto('/playground');
  await expect(fields(page)).toHaveCount(9);
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Import .md').setInputFiles({
    name: 'notes.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# Imported\n\nOne paragraph.\n'),
  });
  await expect(fields(page)).toHaveText(['Imported', 'One paragraph.']);
});
