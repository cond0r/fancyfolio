import {
  type Browser,
  type BrowserContextOptions,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { signIn } from './sign-in.ts';

const noor = { email: 'qa-other@example.test', password: 'qa-other-password-not-secret' };
const baseURL = 'http://localhost:3200';
const experiencesPage = `${baseURL}/dashboard/experiences`;
const publicHome = 'http://noor.localhost:3200/';
const CONFLICT = 'Changed elsewhere; reload and try again';
const NOT_FOUND = 'This item no longer exists. Reload the page.';
const INVALID = 'Some values were refused. Check the marked fields.';

type Values = Partial<Record<'Company' | 'Role' | 'Location' | 'Starts' | 'Ends', string>>;

let session: BrowserContextOptions['storageState'];

async function asNoor(browser: Browser) {
  const context = await browser.newContext({ baseURL, storageState: session });
  const page = await context.newPage();
  await page.goto(experiencesPage);
  return page;
}

async function submit(page: Page, scope: ReturnType<Page['getByRole']>, button: string) {
  const answered = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url() === experiencesPage,
  );
  await scope.getByRole('button', { name: button, exact: true }).click();
  await answered;
}

async function fill(scope: ReturnType<Page['getByRole']>, values: Values) {
  for (const [label, value] of Object.entries(values))
    await scope.getByLabel(label, { exact: true }).fill(value);
}

async function add(page: Page, values: Values) {
  const form = page.getByRole('region', { name: 'Add an experience' });
  await fill(form, values);
  await submit(page, form, 'Add experience');
  await expect(itemOf(page, values.Company ?? '')).toHaveCount(1);
  await expect(form.getByLabel('Company')).toHaveValue('');
}

function itemOf(page: Page, company: string) {
  return page.getByRole('article', { name: company, exact: true });
}

async function save(page: Page, company: string, values: Values) {
  const item = itemOf(page, company);
  await fill(item, values);
  await submit(page, item, 'Save');
}

async function publicTimeline(browser: Browser) {
  const visitor = await browser.newPage();
  expect((await visitor.goto(publicHome))?.status()).toBe(200);
  return visitor.getByRole('region', { name: 'Experience' });
}

test('a signed-out visit to the experiences page signs in first', async ({ page }) => {
  await page.goto('/dashboard/experiences');
  await page.waitForURL(`${baseURL}/sign-in?next=%2Fdashboard%2Fexperiences`);
});

test.describe('signed in once as the seeded owner', () => {
  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage({ baseURL });
    await signIn(page, noor.email, noor.password);
    await page.waitForURL(`${baseURL}/dashboard`);
    session = await page.context().storageState();
    await page.context().close();
  });

  test('two adds from the nav make two items and both reach the public timeline', async ({
    browser,
  }) => {
    const page = await asNoor(browser);
    await expect((await publicTimeline(browser)).getByText('Harbor Analytics')).toHaveCount(0);
    await page.goto('/dashboard');
    await page
      .getByRole('navigation', { name: 'Dashboard' })
      .getByRole('link', { name: 'Experience' })
      .click();
    await page.waitForURL(experiencesPage);

    await add(page, { Company: 'Harbor Analytics', Role: 'Data engineer', Starts: '2021-04-01' });
    await add(page, {
      Company: 'Quayside Labs',
      Role: 'Analyst',
      Starts: '2019-02-01',
      Ends: '2021-03-31',
    });

    const timeline = await publicTimeline(browser);
    await expect(timeline.getByText('Data engineer · Harbor Analytics')).toBeVisible();
    await expect(timeline.getByText('Analyst · Quayside Labs')).toBeVisible();
  });

  test('an inline save is kept and reaches the public timeline', async ({ browser }) => {
    const page = await asNoor(browser);
    await add(page, { Company: 'Brightwater Co', Role: 'Data engineer', Starts: '2021-04-01' });
    await expect((await publicTimeline(browser)).getByText('Brightwater Co')).toBeVisible();
    await save(page, 'Brightwater Co', { Role: 'Lead data engineer' });
    const timeline = await publicTimeline(browser);
    await expect(timeline.getByText('Lead data engineer · Brightwater Co')).toBeVisible();
  });

  test('a stale tab shows the conflict with its input, then the stored values after a refresh', async ({
    browser,
  }) => {
    const page = await asNoor(browser);
    await add(page, { Company: 'Saltmarsh Labs', Role: 'Analyst', Starts: '2019-02-01' });
    const other = await asNoor(browser);

    await save(page, 'Saltmarsh Labs', { Location: 'Porto' });
    await save(other, 'Saltmarsh Labs', { Location: 'Lisbon' });
    const stale = itemOf(other, 'Saltmarsh Labs');
    await expect(stale.getByRole('alert')).toHaveText(CONFLICT);
    await expect(stale.getByLabel('Location')).toHaveValue('Lisbon');

    await add(other, { Company: 'Tidewater Co', Role: 'Intern', Starts: '2018-06-01' });
    await expect(itemOf(other, 'Saltmarsh Labs').getByLabel('Location')).toHaveValue('Porto');
  });

  test('a save after a delete shows not-found, keeps its input and the item is gone', async ({
    browser,
  }) => {
    const page = await asNoor(browser);
    await add(page, { Company: 'Fernhill Studio', Role: 'Analyst', Starts: '2019-02-01' });
    await expect((await publicTimeline(browser)).getByText('Fernhill Studio')).toBeVisible();
    const other = await asNoor(browser);
    const draft = page.getByRole('region', { name: 'Add an experience' }).getByLabel('Company');
    await draft.fill('Draft Co');

    await submit(page, itemOf(page, 'Fernhill Studio'), 'Delete');
    await expect(itemOf(page, 'Fernhill Studio')).toHaveCount(0);
    await expect(draft).toHaveValue('Draft Co');

    await save(other, 'Fernhill Studio', { Role: 'Gone' });
    const removed = itemOf(other, 'Fernhill Studio');
    await expect(removed.getByRole('alert')).toHaveText(NOT_FOUND);
    await expect(removed.getByLabel('Role')).toHaveValue('Gone');

    const timeline = await publicTimeline(browser);
    await expect(timeline.getByText('Fernhill Studio')).toHaveCount(0);
  });

  test('a forged or malformed id changes nothing', async ({ browser }) => {
    const page = await asNoor(browser);
    await add(page, { Company: 'Pinecrest Data', Role: 'Engineer', Starts: '2020-01-01' });
    const item = itemOf(page, 'Pinecrest Data');
    for (const id of ['9b2f4c1d-0e3a-4b5c-8d7e-6f1a2b3c4d5e', '../profile']) {
      await item
        .locator('input[name="id"]')
        .first()
        .evaluate((input, forged) => input.setAttribute('value', forged), id);
      await save(page, 'Pinecrest Data', { Role: `Forged ${id}` });
      await expect(item.getByRole('alert')).toHaveText(NOT_FOUND);
    }
    await page.reload();
    await expect(itemOf(page, 'Pinecrest Data').getByLabel('Role')).toHaveValue('Engineer');
  });

  test('refused values show next to their fields and store nothing', async ({ browser }) => {
    const page = await asNoor(browser);
    await add(page, { Company: 'Lowland Freight', Role: 'Engineer', Starts: '2020-01-01' });
    const item = itemOf(page, 'Lowland Freight');

    await save(page, 'Lowland Freight', { Company: '' });
    await expect(item.getByRole('alert')).toHaveText(INVALID);
    await expect(item.getByLabel('Company')).toHaveAccessibleDescription(/Invalid length/);

    await save(page, 'Lowland Freight', { Company: 'Lowland Freight', Ends: '2019-01-01' });
    await expect(item.getByRole('alert')).toHaveText(INVALID);

    await page.reload();
    await expect(itemOf(page, 'Lowland Freight').getByLabel('Ends')).toHaveValue('');
    await expect(page.locator('[required],[maxlength],[minlength],[pattern]')).toHaveCount(0);
  });
});
