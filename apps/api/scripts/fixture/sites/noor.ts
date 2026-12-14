import type { SiteFixture } from '../types.ts';

export const noor: SiteFixture = {
  email: 'qa-other@example.test',
  name: 'Noor Haddad',
  password: 'qa-other-password-not-secret',
  subdomain: 'noor',
  profile: {
    displayName: 'Noor Haddad',
    headline: 'Platform engineer for an invented courier',
    location: 'Amman, Jordan',
    bioMd: 'I keep the build pipelines of an *invented* courier under ten minutes.',
  },
  experiences: [
    {
      company: 'Saffron Parcel',
      role: 'Platform engineer',
      location: 'Remote',
      startsOn: '2021-05-01',
      endsOn: null,
      summaryMd: 'Moved every deploy to **one** pipeline.',
    },
  ],
  projects: [
    {
      name: 'Route Timer',
      description: 'Times each step of an invented delivery route.',
      url: null,
      repoUrl: 'https://example.com/route-timer',
      tags: ['ci'],
    },
  ],
  caseStudies: [
    {
      slug: 'saffron-builds',
      title: 'Ten-minute builds for Saffron Parcel',
      summary: 'How an invented courier halved its build time.',
      published: true,
      bodyMarkdown: `Saffron Parcel is an invented courier. Its builds took twenty minutes.

::metric{value="**10** minutes" label="Build time"}

:::callout{tone="info"}
The courier and its numbers are invented.
:::
`,
    },
  ],
};
