import { expect, type Locator, type Page, test } from '@playwright/test';
import { frame } from '../frame.ts';

const fields = (page: Page) => page.locator('[data-ff-editor] [data-field]');
const handle = (page: Page) => page.locator('[data-ff-handle]');
const plus = (page: Page) => page.locator('[data-ff-insert]');
const callout = (page: Page) => page.locator('[data-ff-editor] aside [data-field]');
const action = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });
const kind = (page: Page, name: string) => page.getByRole('menuitemradio', { name, exact: true });
const remove = (page: Page) => action(page, 'Delete');
const first = (page: Page) => kind(page, 'Text');
const placeholderOf = (field: Locator) => () =>
  field.evaluate((element) => getComputedStyle(element, '::before').content);
const blockAt = (page: Page, index: number) =>
  fields(page).nth(index).locator('xpath=ancestor::*[@data-block-id][1]');

async function open(page: Page) {
  await page.goto('/');
  await expect(fields(page)).toHaveCount(9);
  await page.waitForLoadState('networkidle');
}

async function menuOf(page: Page, index: number, button = handle(page)) {
  await blockAt(page, index).hover();
  await button.click();
}

async function faded(page: Page) {
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
}

async function caretAt(page: Page, index: number, offset: number) {
  await fields(page).nth(index).click();
  await page.keyboard.press('Home');
  for (let step = 0; step < offset; step += 1) await page.keyboard.press('ArrowRight');
}

async function dragAcross(page: Page, from: number, to: number) {
  const start = await fields(page).nth(from).boundingBox();
  const end = await fields(page).nth(to).boundingBox();
  if (start === null || end === null) throw new Error('the fields have no box');
  await page.mouse.move(start.x + 10, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + 10, end.y + end.height / 2, { steps: 5 });
  await page.mouse.up();
}

test('one handle follows the pointer into a callout and deletes a child', {
  tag: '@engine',
}, async ({ page }) => {
  await open(page);
  await caretAt(page, 7, 0);
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect(fields(page)).toHaveCount(10);
  for (const [index, name] of [
    [1, 'Text options, 2 of 8'],
    [7, 'Text options, 1 of 2 in Callout'],
  ] as const) {
    await fields(page).nth(index).hover();
    await expect(handle(page)).toHaveAccessibleName(name);
    const [box, block] = await Promise.all([
      handle(page).boundingBox(),
      blockAt(page, index).boundingBox(),
    ]);
    expect(Math.abs((box?.y ?? 0) - (block?.y ?? Number.POSITIVE_INFINITY))).toBeLessThan(2);
  }
  await expect(handle(page)).toHaveCount(1);
  await handle(page).click();
  await remove(page).click();
  await expect(fields(page)).toHaveCount(9);
  await expect(fields(page).nth(7)).toHaveText('');
  await menuOf(page, 7);
  await remove(page).click();
  await expect(callout(page)).toHaveText(['']);
  await expect(callout(page)).toBeFocused();
});

test('hovering, arrows, a drag selection and the menu commit no block', { tag: '@engine' }, async ({
  page,
}) => {
  await open(page);
  const commits = page.getByTestId('commits');
  await caretAt(page, 1, 0);
  await commits.evaluate((output) => output.replaceChildren());
  for (const index of [0, 2, 3, 4, 7]) await fields(page).nth(index).hover();
  for (let step = 0; step < 3; step += 1) await page.keyboard.press('ArrowDown');
  await expect(fields(page).nth(4)).toBeFocused();
  await dragAcross(page, 1, 2);
  await expect(page.locator('[data-block-id][data-selected]')).toHaveCount(2);
  await page.keyboard.press('ControlOrMeta+/');
  await expect(first(page)).toBeFocused();
  await expect(first(page)).not.toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toBeHidden();
  await frame(page);
  expect(await commits.textContent()).toBe('');
});

test('Ctrl+/ opens the menu on its first item; Escape returns the caret; Delete and undo', {
  tag: '@engine',
}, async ({ page }) => {
  await open(page);
  await fields(page).nth(1).click();
  await page.keyboard.press('Tab');
  await expect(fields(page).nth(2)).toBeFocused();
  await caretAt(page, 2, 3);
  await page.mouse.move(5, 5);
  await page.keyboard.press('ControlOrMeta+/');
  await faded(page);
  await expect(first(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(fields(page).nth(2)).toBeFocused();
  await page.keyboard.type('X');
  await expect(fields(page).nth(2)).toHaveText('ItsX checkout took nine steps.');
  await page.keyboard.press('ControlOrMeta+/');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect(fields(page)).toHaveCount(8);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(fields(page)).toHaveCount(9);
  await expect(fields(page).nth(2)).toHaveText('ItsX checkout took nine steps.');
});

test('Ctrl+/ opens the menu of the caret block before selectionchange reaches the store', {
  tag: '@engine',
}, async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const field = document.querySelectorAll<HTMLElement>('[data-ff-editor] [data-field]')[7];
    if (field === undefined) throw new Error('no eighth field');
    field.focus();
    document.getSelection()?.collapse(field, 0);
    const init = { key: '/', ctrlKey: true, bubbles: true, cancelable: true };
    field.dispatchEvent(new KeyboardEvent('keydown', init));
  });
  await expect(first(page)).toBeFocused();
  await expect(handle(page)).toHaveAccessibleName('Text options, 1 of 1 in Callout');
});

test('a menu whose toggle fires after the focus left the editor keeps the focus out', {
  tag: '@engine',
}, async ({ page }) => {
  await open(page);
  await menuOf(page, 8, plus(page));
  await action(page, 'Bulleted list').evaluate((item) => {
    const outside = document.body.appendChild(document.createElement('button'));
    outside.id = 'outside';
    if (!(item instanceof HTMLElement)) throw new Error('the menu item is no HTML element');
    item.click();
    outside.focus();
  });
  await frame(page);
  await frame(page);
  await expect(page.locator('#outside')).toBeFocused();
});

test('a block selection is outlined, keeps the callout border and is announced', async ({
  page,
}) => {
  await open(page);
  const aside = page.locator('[data-ff-editor] aside');
  const border = () =>
    aside.evaluate((element) => {
      const style = getComputedStyle(element);
      return [style.borderLeftWidth, style.borderLeftStyle, style.borderLeftColor];
    });
  const before = await border();
  await dragAcross(page, 6, 7);
  const selected = page.locator('[data-block-id][data-selected]');
  await expect(selected).toHaveCount(2);
  await expect(selected.last()).toHaveCSS('outline-style', 'solid');
  expect(await border()).toEqual(before);
  await expect(page.locator('[data-ff-live]')).toHaveText('2 blocks selected');
});

test('Ctrl+Z and Ctrl+S in the open menu leave the text and the focus', { tag: '@engine' }, async ({
  page,
}) => {
  await open(page);
  const field = fields(page).nth(4);
  await caretAt(page, 4, 0);
  await page.keyboard.press('End');
  await page.keyboard.type('abc');
  await expect(field).toHaveText('Three steps remained.abc');
  await page.keyboard.press('ControlOrMeta+/');
  await expect(first(page)).toBeFocused();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(field).toHaveText('Three steps remained.abc');
  await expect(first(page)).toBeFocused();
  await page.keyboard.press('ControlOrMeta+s');
  await expect(page.getByRole('status')).toHaveText('Saved');
  await expect(first(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(field).toBeFocused();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(field).toHaveText('Three steps remained.');
});

for (const [name, close] of [
  ['Escape', (page: Page) => page.keyboard.press('Escape')],
  ['a click outside the menu', (page: Page) => page.mouse.click(5, 5)],
] as const) {
  test(`${name} after a pointer-opened menu puts the caret back at its offset`, {
    tag: '@engine',
  }, async ({ page }) => {
    await open(page);
    await caretAt(page, 2, 5);
    await handle(page).click();
    await page.mouse.move(5, 5);
    await faded(page);
    await expect(handle(page)).toBeVisible();
    await expect(first(page)).toBeFocused();
    await close(page);
    await expect(fields(page).nth(2)).toBeFocused();
    await page.keyboard.type('X');
    await expect(fields(page).nth(2)).toHaveText('Its cXheckout took nine steps.');
  });
}

test('Duplicate adds a copy below; Ctrl+Z removes it', async ({ page }) => {
  await open(page);
  await menuOf(page, 2);
  await action(page, 'Duplicate').click();
  await expect(fields(page)).toHaveCount(10);
  await expect(fields(page).nth(3)).toHaveText('Its checkout took nine steps.');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(fields(page)).toHaveCount(9);
});

test('Move down and up restore the order; Move up stops at the top, leaves a callout', async ({
  page,
}) => {
  await open(page);
  const texts = await fields(page).allTextContents();
  await menuOf(page, 1);
  await action(page, 'Move down').click();
  await expect(fields(page).nth(2)).toHaveText(texts[1] ?? '');
  await menuOf(page, 2);
  await action(page, 'Move up').click();
  await expect(fields(page)).toHaveText(texts);
  await menuOf(page, 0);
  await faded(page);
  await expect(action(page, 'Move up')).toHaveAttribute('aria-disabled', 'true');
  await action(page, 'Move up').click({ force: true });
  await expect(action(page, 'Move up')).toBeVisible();
  await expect(fields(page)).toHaveText(texts);
  await page.keyboard.press('Escape');
  await menuOf(page, 7);
  await action(page, 'Move up').click();
  await expect(callout(page)).toHaveText(['']);
  await expect(fields(page).nth(7)).toHaveText(texts[7] ?? '');
});

test('Turn into keeps the text, refuses a metric for text and fills a new callout', {
  tag: '@engine',
}, async ({ page }) => {
  await open(page);
  await menuOf(page, 1);
  await expect(kind(page, 'Text')).toHaveAttribute('aria-checked', 'true');
  await expect(kind(page, 'Metric')).toHaveAttribute('aria-disabled', 'true');
  await kind(page, 'Heading 2').click();
  await expect(blockAt(page, 1).locator('h2')).toHaveText(
    'Larkspur Outfitters is an invented outdoor shop.',
  );
  await caretAt(page, 4, 0);
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await menuOf(page, 5);
  await kind(page, 'Callout').click();
  const fill = page.locator('[data-ff-editor] aside').first().locator('[data-field]');
  await expect(fill).toBeFocused();
  await page.keyboard.type('x');
  await expect(fill).toHaveText('x');
});

test('"+" inserts an empty metric below, the caret and its placeholder in the value', {
  tag: '@engine',
}, async ({ page }) => {
  await open(page);
  await menuOf(page, 7, plus(page));
  await expect(action(page, 'Callout')).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await menuOf(page, 4, plus(page));
  await expect(plus(page)).toHaveAccessibleName('Insert below Text, 5 of 8');
  await action(page, 'Metric').click();
  const value = page.locator('[data-ff-editor] figure [data-field]').first();
  await expect(value).toBeFocused();
  const placeholder = placeholderOf(value);
  await expect.poll(placeholder).toBe('"Metric value"');
  await page.keyboard.type('7');
  await expect(value).toHaveText('7');
  await expect.poll(placeholder).toBe('none');
});

test('an empty paragraph hints at / only while it holds the caret', { tag: '@engine' }, async ({
  page,
}) => {
  await open(page);
  await caretAt(page, 2, 0);
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(fields(page).nth(4)).toBeFocused();
  await expect.poll(placeholderOf(fields(page).nth(4))).toBe('"Type something, or / for blocks"');
  await expect.poll(placeholderOf(fields(page).nth(3))).toBe('none');
});

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 375, height: 640 },
]) {
  test(`both menus are opaque cards fully on a ${viewport.width} px screen`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await open(page);
    for (const button of [handle(page), plus(page)]) {
      await menuOf(page, 2, button);
      await faded(page);
      const menu = page.getByRole('menu');
      await expect(menu).toHaveCSS('background-color', /^rgb\(/);
      const box = await menu.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(220);
      expect(Math.min(box?.x ?? -1, box?.y ?? -1)).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? Infinity)).toBeLessThanOrEqual(viewport.width);
      expect((box?.y ?? 0) + (box?.height ?? Infinity)).toBeLessThanOrEqual(viewport.height);
      await page.keyboard.press('Escape');
    }
  });
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`under an OS in ${colorScheme} the buttons sit on light fills; hover shows a darker fill`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await open(page);
    await blockAt(page, 2).hover();
    const grip = page.locator('[data-ff-grip]');
    const colorOf = (locator: Locator) =>
      locator.evaluate((element) => getComputedStyle(element).color);
    const fillOf = (locator: Locator) =>
      locator.evaluate((element) => getComputedStyle(element).backgroundColor);
    const lightness = (color: string) =>
      (color.match(/\d+/g) ?? []).slice(0, 3).reduce((sum, value) => sum + Number(value), 0);
    const solid = /^rgb\(/;
    for (const button of [plus(page), handle(page), grip]) {
      await expect(button).toHaveCSS('background-color', solid);
      expect(lightness(await fillOf(button))).toBeGreaterThan(600);
    }
    const rest = await colorOf(grip);
    const restFill = await fillOf(grip);
    expect(rest).toBe(await colorOf(plus(page)));
    await grip.hover();
    expect(lightness(await colorOf(grip))).toBeLessThan(lightness(rest));
    expect(lightness(await fillOf(grip))).toBeLessThan(lightness(restFill) - 30);
  });
}

test.describe('on a 375 px touch screen', () => {
  test.use({ viewport: { width: 375, height: 640 }, hasTouch: true });

  test('a tapped field shows its handle; the menu fits and follows a scroll', {
    tag: '@engine',
  }, async ({ page }) => {
    await open(page);
    const field = fields(page).nth(1);
    await field.tap();
    await expect(field).toBeFocused();
    await expect(field).toHaveCSS('outline-style', 'none');
    await expect(handle(page)).toBeVisible();
    await expect(handle(page)).toHaveAccessibleName('Text options, 2 of 8');
    for (const button of [handle(page), plus(page)]) {
      const rect = await button.boundingBox();
      expect(rect?.x).toBeGreaterThanOrEqual(0);
      expect(Math.min(rect?.width ?? 0, rect?.height ?? 0)).toBeGreaterThanOrEqual(24);
    }
    await page.evaluate(() => {
      document.body.style.paddingBottom = '100vh';
    });
    await field.evaluate((element) =>
      element.scrollIntoView({ block: 'start', behavior: 'instant' }),
    );
    await handle(page).tap();
    await faded(page);
    await expect(first(page)).toBeFocused();
    const menu = page.getByRole('menu');
    const box = await menu.boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? Number.POSITIVE_INFINITY)).toBeLessThanOrEqual(375);
    const gap = async () => {
      const [menuBox, handleBox] = await Promise.all([
        menu.boundingBox(),
        handle(page).boundingBox(),
      ]);
      return Math.round((menuBox?.y ?? 0) - (handleBox?.y ?? 0));
    };
    const offset = await gap();
    const top = (await handle(page).boundingBox())?.y;
    await page.mouse.move(5, 5);
    await page.evaluate(() => window.scrollBy(0, 40));
    await expect.poll(async () => (await handle(page).boundingBox())?.y).not.toBe(top);
    await expect.poll(gap).toBe(offset);
    await page.keyboard.press('Escape');
    await expect(field).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(handle(page)).toHaveAccessibleName('Text options, 3 of 8');
    await fields(page).nth(2).blur();
    await fields(page).nth(2).hover();
    await expect(handle(page)).toBeHidden();
  });
});
