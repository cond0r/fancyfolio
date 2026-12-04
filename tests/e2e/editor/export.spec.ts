import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('Mod+S saves the fixture blocks and Export .md downloads that document', async ({ page }) => {
  await page.goto('/playground');
  const fields = page.locator('[data-ff-editor] [data-field]');
  await expect(fields).toHaveCount(9);
  await page.waitForLoadState('networkidle');
  await fields.nth(1).click();
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.getByRole('status')).toHaveText('Saved');
  const saved = page.getByTestId('saved');
  await expect(saved).toHaveAttribute('data-blocks', '8');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export .md' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('document.md');
  expect(await readFile(await download.path(), 'utf8')).toBe(await saved.textContent());
});
