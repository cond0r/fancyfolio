import { expect, type Page, test } from '@playwright/test';

const fields = (page: Page) => page.locator('[data-ff-editor] [data-field]');

test('pasted markdown splits the paragraph into blocks and ignores text/html', {
  tag: '@engine',
}, async ({ page }) => {
  await page.goto('/');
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

test('an imported .md file adds its blocks, renders only them, and imports again', async ({
  page,
}) => {
  await page.goto('/');
  await expect(fields(page)).toHaveCount(9);
  await page.waitForLoadState('networkidle');
  const before = await fields(page).allTextContents();
  const ids = await page
    .locator('[data-ff-editor] [data-block-id]')
    .evaluateAll((blocks) => blocks.map((block) => block.getAttribute('data-block-id')));
  const commits = page.getByTestId('commits');
  const file = {
    name: 'notes.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# Imported\n\nOne paragraph.\n'),
  };
  await commits.evaluate((output) => output.replaceChildren());
  await page.getByLabel('Import .md').setInputFiles(file);
  await expect(fields(page)).toHaveText([...before, 'Imported', 'One paragraph.']);
  const rendered = async () => new Set((await commits.textContent())?.trim().split(/\s+/));
  await expect.poll(async () => (await rendered()).size).toBe(2);
  const after = await rendered();
  expect(ids.filter((id) => id !== null && after.has(id))).toEqual([]);
  await page.getByLabel('Import .md').setInputFiles(file);
  await expect(fields(page)).toHaveText([
    ...before,
    'Imported',
    'One paragraph.',
    'Imported',
    'One paragraph.',
  ]);
});
