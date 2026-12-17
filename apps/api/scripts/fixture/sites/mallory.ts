import type { SiteFixture } from '../types.ts';

const bioMd = [
  '[click](javascript:alert(1)) [entity](&#106;avascript:alert(1)) <javascript:alert(1)> [data](data:text/html,x)',
  '',
  '![pixel](https://tracker.example.test/pixel.gif)',
  '',
  '<img src=x onerror=alert(1)>',
  '',
  '<iframe src="https://tracker.example.test/frame"></iframe>',
  '',
  '<svg onload=alert(1)></svg>',
  '',
  '::metric{onclick="alert(1)" style="position:fixed"}',
  '',
  ':::callout{class="fixed inset-0"}',
  '<script>alert(1)</script>',
  ':::',
].join('\n');

export const mallory: SiteFixture = {
  email: 'hostile@example.test',
  name: 'Mallory Fixture',
  password: 'hostile-password-not-secret',
  subdomain: 'mallory',
  profile: {
    displayName: '</title><script>alert(1)</script>',
    headline: '"><img src=x onerror=alert(1)>',
    location: '<svg onload=alert(1)>',
    bioMd,
    links: [
      { label: '<img src=x onerror=alert(1)>', url: 'https://"><svg/onload=alert(1)>' },
      { label: 'Login', url: 'https://mallory:secret@tracker.example.test/' },
    ],
  },
  experiences: [
    {
      company: 'Evil Corp',
      role: '<script>alert(1)</script>',
      location: '<img src=x onerror=alert(1)>',
      startsOn: '2020-01-01',
      endsOn: null,
      summaryMd: '<img src=x onerror=alert(1)> [x](vbscript:msgbox(1))',
    },
  ],
  projects: [
    {
      name: '<iframe src=javascript:alert(1)>',
      description: '<b onmouseover=alert(1)>x</b>',
      url: null,
      repoUrl: 'https://code.example.test/mallory',
      tags: ['<b>t</b>'],
    },
  ],
  caseStudies: [
    {
      slug: 'hostile-card',
      title: '<img src=x onerror=alert(1)>',
      summary: '<script>alert(1)</script>',
      published: true,
      bodyMarkdown: 'A plain body.\n',
    },
  ],
};
