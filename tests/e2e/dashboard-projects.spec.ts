import { expect, type Page, test } from '@playwright/test';
import { baseURL, CONFLICT, INVALID, NOT_FOUND, ownerPage } from './owner-page.ts';

const {
  url: projectsPage,
  asNoor,
  submit,
  fill,
  itemOf,
  save,
  publicHomeOf: publicProjects,
  control: field,
} = ownerPage('/dashboard/projects', (scope, label) =>
  scope.getByRole('textbox', { name: label, exact: true }),
);

type Values = Partial<
  Record<'Name' | 'Description' | 'Website' | 'Source' | 'Tags (comma-separated)', string>
>;

async function add(page: Page, values: Values) {
  const form = page.getByRole('region', { name: 'Add a project' });
  await fill(form, values);
  await submit(page, form, 'Add project');
  await expect(itemOf(page, values.Name ?? '')).toHaveCount(1);
  await expect(field(form, 'Name')).toHaveValue('');
}

test('a signed-out visit to the projects page signs in first', async ({ page }) => {
  await page.goto('/dashboard/projects');
  await page.waitForURL(`${baseURL}/sign-in?next=%2Fdashboard%2Fprojects`);
});

test.describe('signed in as the seeded owner', () => {
  test('two adds from the nav make two items and both reach the public list', async ({
    browser,
  }) => {
    const page = await asNoor(browser);
    await expect((await publicProjects(browser)).getByText('ledger-check')).toHaveCount(0);
    await page.goto('/dashboard');
    await page
      .getByRole('navigation', { name: 'Dashboard' })
      .getByRole('link', { name: 'Projects' })
      .click();
    await page.waitForURL(projectsPage);
    await expect(page.getByRole('heading', { name: 'Your projects' })).toBeVisible();
    const before = await page.getByRole('article').count();

    await add(page, {
      Name: 'ledger-check',
      Description: 'Reconciles ledgers.',
      Website: 'https://ledger-check.example.test',
      'Tags (comma-separated)': 'postgres, typescript',
    });
    await add(page, { Name: 'queue-lab' });
    await expect(page.getByRole('article')).toHaveCount(before + 2);

    const site = await publicProjects(browser);
    const card = site
      .getByRole('listitem')
      .filter({ has: site.getByRole('heading', { name: 'ledger-check' }) });
    await expect(site.getByRole('heading', { name: 'queue-lab' })).toBeVisible();
    await expect(card.getByRole('listitem').filter({ hasText: 'postgres' })).toHaveCount(1);
    await expect(card.getByRole('link', { name: 'Website' })).toHaveAttribute(
      'href',
      'https://ledger-check.example.test',
    );
  });

  test('an inline save is kept and reaches the public list', async ({ browser }) => {
    const page = await asNoor(browser);
    await add(page, { Name: 'books-audit', Description: 'Audits books.' });
    await expect((await publicProjects(browser)).getByText('Audits books.')).toBeVisible();
    await save(page, 'books-audit', { Description: 'Checks double-entry books.' });
    await page.reload();
    await expect(field(itemOf(page, 'books-audit'), 'Description')).toHaveValue(
      'Checks double-entry books.',
    );
    const site = await publicProjects(browser);
    await expect(site.getByText('Checks double-entry books.')).toBeVisible();
  });

  test('a stale tab shows the conflict with its input, then the stored values after a reload', async ({
    browser,
  }) => {
    const page = await asNoor(browser);
    await add(page, { Name: 'tide-tables' });
    const other = await asNoor(browser);

    await save(page, 'tide-tables', { Description: 'First' });
    await save(other, 'tide-tables', { Description: 'Second' });
    const stale = itemOf(other, 'tide-tables');
    await expect(stale.getByRole('alert')).toHaveText(CONFLICT);
    await expect(field(stale, 'Description')).toHaveValue('Second');

    await page.reload();
    await expect(field(itemOf(page, 'tide-tables'), 'Description')).toHaveValue('First');
  });

  test('a save after a delete shows not-found, keeps its input and the item is gone', async ({
    browser,
  }) => {
    const page = await asNoor(browser);
    await add(page, { Name: 'cargo-sim' });
    await expect((await publicProjects(browser)).getByText('cargo-sim')).toBeVisible();
    const other = await asNoor(browser);

    await submit(page, itemOf(page, 'cargo-sim'), 'Delete');
    await expect(itemOf(page, 'cargo-sim')).toHaveCount(0);

    await save(other, 'cargo-sim', { Description: 'Gone' });
    const removed = itemOf(other, 'cargo-sim');
    await expect(removed.getByRole('alert')).toHaveText(NOT_FOUND);
    await expect(field(removed, 'Description')).toHaveValue('Gone');

    await expect((await publicProjects(browser)).getByText('cargo-sim')).toHaveCount(0);
  });

  test('hostile links and a long tag show next to their fields and store nothing', async ({
    browser,
  }) => {
    const page = await asNoor(browser);
    let dialogs = 0;
    page.on('dialog', () => {
      dialogs += 1;
    });
    await add(page, { Name: 'harbor-map', Website: 'https://harbor-map.example.test' });
    const item = itemOf(page, 'harbor-map');

    await save(page, 'harbor-map', {
      Website: 'http://insecure.example.test',
      Source: 'javascript:alert(1)',
    });
    await expect(item.getByRole('alert')).toHaveText(INVALID);
    await expect(field(item, 'Website')).toHaveAccessibleDescription(/.+/);
    await expect(field(item, 'Source')).toHaveAccessibleDescription(/.+/);

    await save(page, 'harbor-map', {
      Website: 'https://harbor-map.example.test',
      Source: '',
      'Tags (comma-separated)': 'x'.repeat(33),
    });
    await expect(item.getByRole('alert')).toHaveText(INVALID);
    await expect(field(item, 'Tags (comma-separated)')).toHaveAccessibleDescription(/.+/);

    await page.reload();
    const stored = itemOf(page, 'harbor-map');
    await expect(field(stored, 'Website')).toHaveValue('https://harbor-map.example.test');
    await expect(field(stored, 'Source')).toHaveValue('');
    await expect(field(stored, 'Tags (comma-separated)')).toHaveValue('');
    await expect(page.locator('[required],[maxlength],[minlength],[pattern]')).toHaveCount(0);
    expect(dialogs).toBe(0);
  });
});
