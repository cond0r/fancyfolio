import { expect, type Page, test } from '@playwright/test';
import { baseURL, CONFLICT, INVALID, NOT_FOUND, ownerPage } from './owner-page.ts';

const {
  url: experiencesPage,
  asNoor,
  submit,
  fill,
  itemOf,
  save,
  publicHomeOf,
} = ownerPage('/dashboard/experiences', (scope, label) => scope.getByLabel(label, { exact: true }));

type Values = Partial<Record<'Company' | 'Role' | 'Location' | 'Starts' | 'Ends', string>>;

async function add(page: Page, values: Values) {
  const form = page.getByRole('region', { name: 'Add an experience' });
  await fill(form, values);
  await submit(page, form, 'Add experience');
  await expect(itemOf(page, values.Company ?? '')).toHaveCount(1);
  await expect(form.getByLabel('Company')).toHaveValue('');
}

async function publicTimeline(browser: Parameters<typeof asNoor>[0]) {
  return (await publicHomeOf(browser)).getByRole('region', { name: 'Experience' });
}

test('a signed-out visit to the experiences page signs in first', async ({ page }) => {
  await page.goto('/dashboard/experiences');
  await page.waitForURL(`${baseURL}/sign-in?next=%2Fdashboard%2Fexperiences`);
});

test.describe('signed in as the seeded owner', () => {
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
