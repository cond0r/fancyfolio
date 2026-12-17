import type { SiteFixture } from '../types.ts';

export const ines: SiteFixture = {
  email: 'qa-owner@example.test',
  name: 'Ines Duarte',
  password: 'qa-owner-password-not-secret',
  subdomain: 'ines',
  domain: 'ines.example',
  profile: {
    displayName: 'Ines Duarte',
    headline: 'Product engineer for small online shops',
    location: 'Porto, Portugal',
    bioMd:
      'I build **checkout** and *catalogue* tools for invented shops.\n\nEvery name on this page is [fictional](https://example.com).',
    links: [
      { label: 'Code', url: 'https://code.example.test/ines' },
      { label: 'Email', url: 'mailto:ines@example.test' },
    ],
  },
  experiences: [
    {
      company: 'Larkspur Outfitters',
      role: 'Senior product engineer',
      location: 'Remote',
      startsOn: '2023-03-01',
      endsOn: null,
      summaryMd: 'Cut the checkout from **nine** steps to three.',
    },
    {
      company: 'Quillfern Books',
      role: 'Frontend engineer',
      location: 'Porto',
      startsOn: '2019-09-01',
      endsOn: '2023-02-28',
      summaryMd: 'Moved the catalogue search to a *typed* query layer.',
    },
  ],
  projects: [
    {
      name: 'Shelf Notes',
      description: 'A reading log for an invented bookshop.',
      url: 'https://example.com/shelf-notes',
      repoUrl: null,
      tags: ['typescript', 'postgres'],
    },
  ],
  caseStudies: [
    {
      slug: 'larkspur-checkout',
      title: 'A three-step checkout for Larkspur Outfitters',
      summary: 'How an invented shop lost six checkout steps.',
      published: true,
      bodyMarkdown: `Larkspur Outfitters is an invented outdoor shop. Its checkout took nine steps.

- Cut the form down to **one** page

## Result

::metric{value="**3** steps" label="Checkout length"}

:::callout{tone="info"}
The shop and its numbers are invented.
:::

![The new checkout]()
`,
    },
    {
      slug: 'quillfern-search',
      title: 'Search for Quillfern Books',
      summary: 'A draft about an invented catalogue.',
      published: false,
      bodyMarkdown: `Quillfern Books is an invented bookshop.

::metric{value="40 ms" label="Median search"}

:::callout{tone="info"}
This draft is not published.
:::
`,
    },
  ],
};
