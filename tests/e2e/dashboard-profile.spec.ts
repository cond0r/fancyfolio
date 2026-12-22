import {
  type Browser,
  type BrowserContextOptions,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { signIn } from './sign-in.ts';

const noor = { email: 'qa-other@example.test', password: 'qa-other-password-not-secret' };
const profilePage = 'http://localhost:3200/dashboard/profile';
const publicHome = 'http://noor.localhost:3200/';
const INVALID = 'Some values were refused. Check the marked fields.';

const baseURL = 'http://localhost:3200';
let session: BrowserContextOptions['storageState'];

async function asNoor(browser: Browser) {
  const context = await browser.newContext({ baseURL, storageState: session });
  return context.newPage();
}

async function save(page: Page) {
  const answered = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url() === profilePage,
  );
  await page.getByRole('button', { name: 'Save profile' }).click();
  await answered;
}

function alertOf(page: Page) {
  return page.getByRole('main').getByRole('alert');
}

test('a signed-out visit to the profile page signs in first', async ({ page }) => {
  await page.goto('/dashboard/profile');
  await page.waitForURL('http://localhost:3200/sign-in?next=%2Fdashboard%2Fprofile');
});

test.describe('signed in once as the seeded owner', () => {
  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage({ baseURL });
    await signIn(page, noor.email, noor.password);
    await page.waitForURL(`${baseURL}/dashboard`);
    session = await page.context().storageState();
    await page.context().close();
  });

  test('the owner reaches the profile from the nav and the public page follows the save', async ({
    browser,
  }) => {
    const page = await asNoor(browser);
    expect((await page.goto(publicHome))?.status()).toBe(200);
    await page.goto('/dashboard');
    const profile = page.getByRole('navigation', { name: 'Dashboard' }).getByRole('link', {
      name: 'Profile',
    });
    await profile.click();
    await page.waitForURL(profilePage);
    const html = await (await page.request.get(profilePage)).text();
    expect(html).toContain('Save profile');
    expect(html).not.toContain('avatarUrl');

    const typed = {
      'Display name': 'Noor Lindqvist',
      Headline: 'Staff platform engineer',
      Location: 'Bergen',
      'Bio (markdown)': 'I keep *invented* pipelines fast.',
      'Link 1 label': 'Code',
      'Link 1 URL': 'https://code.example.test/noor',
    };
    for (const [label, value] of Object.entries(typed)) await page.getByLabel(label).fill(value);
    await save(page);
    await expect(page.getByLabel('Link 2 label')).toBeVisible();
    await page.reload();
    for (const [label, value] of Object.entries(typed))
      await expect(page.getByLabel(label)).toHaveValue(value);

    await page.goto(publicHome);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Noor Lindqvist');
    await expect(page.getByText('Staff platform engineer')).toBeVisible();
  });

  test('a stale tab shows the conflict and keeps its input', async ({ browser }) => {
    const page = await asNoor(browser);
    await page.goto(profilePage);
    const second = await page.context().newPage();
    await second.goto(profilePage);

    await page.getByLabel('Headline').fill('First save');
    await save(page);

    await second.getByLabel('Headline').fill('Second save');
    await save(second);
    await expect(alertOf(second)).toHaveText('Changed elsewhere; reload and try again');
    await expect(second.getByLabel('Headline')).toHaveValue('Second save');

    await page.reload();
    await expect(page.getByLabel('Headline')).toHaveValue('First save');
  });

  test('refused values show next to their fields and store nothing', async ({ browser }) => {
    const page = await asNoor(browser);
    await page.goto(profilePage);
    const before = await page.getByLabel('Display name').inputValue();

    await page.getByLabel('Display name').fill('x'.repeat(81));
    await page.getByLabel('Link 1 URL').fill('javascript:alert(1)');
    await save(page);
    await expect(alertOf(page)).toHaveText(INVALID);
    await expect(page.getByLabel('Display name')).toHaveAccessibleDescription(/Invalid length/);
    await expect(page.getByRole('group', { name: 'Links' }).locator('p.text-red-700')).toHaveCount(
      1,
    );
    await expect(page.getByLabel('Link 1 URL')).toHaveValue('javascript:alert(1)');

    await page.reload();
    await expect(page.getByLabel('Display name')).toHaveValue(before);
    await expect(page.getByLabel('Link 1 URL')).not.toHaveValue('javascript:alert(1)');
  });

  test('Save shows its pending state until the action answers', async ({ browser }) => {
    const page = await asNoor(browser);
    await page.goto(profilePage);
    await page.route(profilePage, async (route) => {
      if (route.request().method() === 'POST') await new Promise((done) => setTimeout(done, 1500));
      await route.continue();
    });
    const saving = save(page);
    await expect(page.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    await saving;
    await expect(page.getByRole('button', { name: 'Save profile' })).toBeEnabled();
  });
});
