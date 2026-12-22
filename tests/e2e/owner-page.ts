import { type Browser, expect, type Page } from '@playwright/test';

export const baseURL = 'http://localhost:3200';
export const noorSession = 'test-results/noor-session.json';
const publicHome = 'http://noor.localhost:3200/';
export const CONFLICT = 'Changed elsewhere; reload and try again';
export const NOT_FOUND = 'This item no longer exists. Reload the page.';
export const INVALID = 'Some values were refused. Check the marked fields.';

type Scope = ReturnType<Page['getByRole']>;

type Control = (scope: Scope, label: string) => ReturnType<Scope['getByLabel']>;

export function ownerPage(path: string, control: Control) {
  const url = `${baseURL}${path}`;

  async function asNoor(browser: Browser) {
    const context = await browser.newContext({ baseURL, storageState: noorSession });
    const page = await context.newPage();
    await page.goto(url);
    return page;
  }

  async function submit(page: Page, scope: Scope, button: string) {
    const answered = page.waitForResponse(
      (response) => response.request().method() === 'POST' && response.url() === url,
    );
    await scope.getByRole('button', { name: button, exact: true }).click();
    await answered;
  }

  async function fill(scope: Scope, values: Record<string, string>) {
    for (const [label, value] of Object.entries(values)) await control(scope, label).fill(value);
  }

  function itemOf(page: Page, name: string) {
    return page.getByRole('article', { name, exact: true });
  }

  async function save(page: Page, name: string, values: Record<string, string>) {
    const item = itemOf(page, name);
    await fill(item, values);
    await submit(page, item, 'Save');
  }

  async function publicHomeOf(browser: Browser) {
    const visitor = await browser.newPage();
    expect((await visitor.goto(publicHome))?.status()).toBe(200);
    return visitor;
  }

  return { url, asNoor, submit, fill, itemOf, save, publicHomeOf, control };
}
