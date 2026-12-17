import { expect, type Page, test } from '@playwright/test';

async function visit(page: Page, site: string, path = '/'): Promise<string[]> {
  const host = `${site}.localhost:3200`;
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('dialog', (dialog) => {
    problems.push(`dialog: ${dialog.message()}`);
    void dialog.dismiss();
  });
  page.on('request', (request) => {
    if (new URL(request.url()).host !== host) problems.push(`request: ${request.url()}`);
  });
  expect((await page.goto(`http://${host}${path}`))?.status()).toBe(200);
  await page.waitForLoadState('networkidle');
  return problems;
}

async function expectInert(page: Page, hrefs: string[]) {
  const main = page.locator('main');
  await expect(
    main.locator('img, svg, iframe, script:not([type="application/ld+json"])'),
  ).toHaveCount(0);
  const attributes = await main
    .locator('*')
    .evaluateAll((nodes) => nodes.flatMap((node) => node.getAttributeNames()));
  expect(attributes.filter((name) => name === 'style' || name.startsWith('on'))).toEqual([]);
  expect(
    await main.locator('[href]').evaluateAll((links) => links.map((a) => a.getAttribute('href'))),
  ).toEqual(hrefs);
}

async function jsonLd(page: Page) {
  const scripts = page.locator('script[type="application/ld+json"]');
  await expect(scripts).toHaveCount(1);
  return JSON.parse((await scripts.textContent()) ?? '');
}

test('a tenant home shows the whole portfolio, its metadata and one Person JSON-LD', async ({
  page,
}) => {
  const problems = await visit(page, 'ines');
  const name = 'Ines Duarte';
  const headline = 'Product engineer for small online shops';
  const canonical = 'https://ines.example/';
  for (const link of ['Code', 'Email']) {
    await expect(page.getByRole('link', { name: link })).toHaveAttribute('rel', 'nofollow ugc');
  }
  await expect(page.locator('main p strong').first()).toHaveText('checkout');
  await expect(page.getByRole('region', { name: 'Experience' }).locator('h3, h3 + p')).toHaveText([
    'Senior product engineer · Larkspur Outfitters',
    'Mar 2023 – Present · Remote',
    'Frontend engineer · Quillfern Books',
    'Sep 2019 – Feb 2023 · Porto',
  ]);
  await expect(page.getByRole('link', { name: 'Website' })).toHaveAttribute(
    'href',
    'https://example.com/shelf-notes',
  );
  const cards = page.getByRole('region', { name: 'Case studies' }).getByRole('link');
  await expect(cards).toHaveCount(1);
  await expect(cards).toHaveAttribute('href', '/case-studies/larkspur-checkout');
  await expect(page).toHaveTitle(name);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical);
  for (const [selector, content] of [
    ['name="description"', headline],
    ['property="og:type"', 'website'],
    ['property="og:url"', canonical],
    ['property="og:title"', name],
    ['property="og:description"', headline],
    ['property="og:site_name"', name],
    ['name="twitter:card"', 'summary'],
    ['name="twitter:title"', name],
    ['name="twitter:description"', headline],
  ]) {
    await expect(page.locator(`meta[${selector}]`)).toHaveAttribute('content', content);
  }
  expect(await jsonLd(page)).toEqual({
    '@context': 'https://schema.org',
    '@type': 'Person',
    name,
    jobTitle: headline,
    url: canonical,
    sameAs: ['https://code.example.test/ines'],
  });
  expect(problems).toEqual([]);
});

test('a site without a custom domain is canonical on its subdomain', async ({ page }) => {
  await visit(page, 'noor');
  const canonical = 'https://noor.localhost/';
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical);
  expect((await jsonLd(page)).url).toBe(canonical);
});

test('an unknown site answers 404 with its own page', async ({ page }) => {
  expect((await page.goto('http://nobody-here.localhost:3200/'))?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This portfolio does not exist');
});

test('a hostile tenant home renders inert and reads its payloads literally', async ({ page }) => {
  const payload = '</title><script>alert(1)</script>';
  const problems = await visit(page, 'mallory');
  await expect(page).toHaveTitle(payload);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(payload);
  await expectInert(page, ['https://code.example.test/mallory', '/case-studies/hostile-card']);
  expect((await jsonLd(page)).name).toBe(payload);
  expect(problems).toEqual([]);
});

test('a case-study card opens its published case study, rendered from its blocks', async ({
  page,
}) => {
  const problems = await visit(page, 'ines');
  await page.getByRole('region', { name: 'Case studies' }).getByRole('link').click();
  await expect(page).toHaveURL('http://ines.localhost:3200/case-studies/larkspur-checkout');
  const main = page.locator('main');
  const summary = 'How an invented shop lost six checkout steps.';
  await expect(main.getByRole('link', { name: '← Ines Duarte' })).toHaveAttribute('href', '/');
  await expect(main.locator('h1, h1 + p, h2, figure strong, aside')).toHaveText([
    'A three-step checkout for Larkspur Outfitters',
    summary,
    'Result',
    '3',
    'The shop and its numbers are invented.',
  ]);
  await expect(page).toHaveTitle('A three-step checkout for Larkspur Outfitters – Ines Duarte');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://ines.example/case-studies/larkspur-checkout',
  );
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', summary);
  expect(problems).toEqual([]);
});

test('only the exact slug of a published case study of the site resolves', async ({ page }) => {
  for (const slug of [
    'Larkspur-checkout',
    'larkspur',
    'larkspur-checkout-x',
    'quillfern-search',
    'saffron-builds',
    '_',
  ]) {
    const res = await page.goto(`http://ines.localhost:3200/case-studies/${slug}`);
    expect(res?.status(), slug).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'This case study does not exist',
    );
    expect(await page.content()).not.toMatch(/three-step checkout|Search for Quillfern|Ten-minute/);
  }
});

test('a list item with a mark reads as one run of text', async ({ page }) => {
  await visit(page, 'ines', '/case-studies/larkspur-checkout');
  const item = page.locator('[data-ff-list]');
  await expect(item).toHaveText('Cut the form down to one page');
  const gap = await item.evaluate((node) => {
    const range = document.createRange();
    range.setStart(node, 0);
    range.setEnd(node, 1);
    const textEnd = range.getBoundingClientRect().right;
    range.setStart(node, 1);
    range.setEnd(node, 2);
    return range.getBoundingClientRect().left - textEnd;
  });
  expect(gap).toBeCloseTo(0, 0);
});

test('a hostile case study renders inert and reads its payloads literally', async ({ page }) => {
  const title = '<img src=x onerror=alert(1)>';
  const problems = await visit(page, 'mallory', '/case-studies/hostile-card');
  await expect(page).toHaveTitle(`${title} – </title><script>alert(1)</script>`);
  await expect(page.locator('h1, h1 + p')).toHaveText([title, '<script>alert(1)</script>']);
  await expectInert(page, ['/']);
  expect(problems).toEqual([]);
});
