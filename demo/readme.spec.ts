import { mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { type Browser, expect, type Locator, type Page, test } from '@playwright/test';

const clips = join(import.meta.dirname, '..', 'test-results', 'demo', 'clips');
const fields = (page: Page) => page.locator('[data-ff-editor] [data-field]');
const blockOf = (inner: Locator) => inner.locator('xpath=ancestor::*[@data-block-id][1]');
const typing = { delay: 70 };
const notes =
  '# Release notes\n\nWritten in **markdown**, opened as blocks.\n\n- Import\n- Export\n';

async function record(browser: Browser, baseURL: string | undefined, width: number) {
  const size = { width, height: 720 };
  const context = await browser.newContext({
    baseURL,
    viewport: size,
    permissions: ['clipboard-read', 'clipboard-write'],
    recordVideo: { dir: clips, size },
  });
  await context.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = 'nextjs-portal { display: none !important; }';
      document.head.append(style);
    });
  });
  return { context, page: await context.newPage() };
}

async function keep(page: Page, name: string) {
  const video = page.video();
  await page.context().close();
  const path = await video?.path();
  if (path === undefined) throw new Error(`${name} recorded no video`);
  mkdirSync(clips, { recursive: true });
  renameSync(path, join(clips, `${name}.webm`));
}

async function open(page: Page) {
  await page.goto('/');
  await expect(fields(page)).toHaveCount(9);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(800);
}

async function slash(page: Page, query: string, text: string) {
  await page.keyboard.press('Enter');
  await page.keyboard.type(query, { delay: 140 });
  await page.waitForTimeout(500);
  await page.keyboard.press('Enter');
  await page.keyboard.type(text, typing);
  await page.waitForTimeout(600);
}

async function drag(page: Page, block: Locator, over: Locator) {
  await block.hover();
  const grip = await page.locator('[data-ff-grip]').boundingBox();
  const target = await over.boundingBox();
  if (grip === null || target === null) throw new Error('the drag has no boxes');
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2, { steps: 8 });
  await page.mouse.down();
  await page.mouse.move(target.x + 10, target.y + target.height * 0.25, { steps: 30 });
  await page.waitForTimeout(400);
  await page.mouse.up();
  await page.waitForTimeout(900);
}

test('one browser: typing, the slash menu, a drag and markdown in and out', async ({
  browser,
  baseURL,
}) => {
  const { page } = await record(browser, baseURL, 1280);
  await open(page);
  await fields(page).nth(1).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' Each keystroke renders only this block.', typing);
  await page.waitForTimeout(600);
  await slash(page, '/hea', 'Its own editor engine');
  await slash(page, '/call', 'Blocks are plain React components.');
  await drag(page, blockOf(fields(page).nth(2)), blockOf(fields(page).nth(0)));
  await expect(fields(page).first()).toHaveText('Its own editor engine');
  await page.getByLabel('Import .md').setInputFiles({
    name: 'notes.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from(notes),
  });
  await expect(fields(page).first()).toHaveText('Release notes');
  await page.waitForTimeout(1200);
  await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export .md' }).click(),
  ]);
  await page.waitForTimeout(1200);
  await keep(page, 'solo');
});

test('two browsers: Share copies a link and both edit the same document', async ({
  browser,
  baseURL,
}) => {
  const [a, b] = await Promise.all([record(browser, baseURL, 640), record(browser, baseURL, 640)]);
  await Promise.all([open(a.page), open(b.page)]);
  await a.page.getByRole('button', { name: 'Copy share link' }).click();
  await expect(a.page.getByRole('button', { name: 'Link copied' })).toBeVisible();
  const link = await a.page.evaluate(() => navigator.clipboard.readText());
  await b.page.goto(link);
  await expect(fields(b.page)).toHaveCount(9);
  await b.page.waitForTimeout(800);
  await fields(a.page).nth(2).click();
  await a.page.keyboard.press('End');
  await a.page.keyboard.type(' Edited live.', typing);
  await expect(fields(b.page).nth(2)).toContainText('Edited live.');
  await fields(b.page).nth(4).click();
  await b.page.keyboard.press('End');
  await b.page.keyboard.type(' From the other tab.', typing);
  await expect(fields(a.page).nth(4)).toContainText('From the other tab.');
  await a.page.waitForTimeout(1500);
  await Promise.all([keep(a.page, 'left'), keep(b.page, 'right')]);
});
