import type { SiteBundle } from '@fancyfolio/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CaseStudyCards } from '../components/portfolio/case-study-cards.tsx';
import { ProjectList } from '../components/portfolio/projects.tsx';
import { Timeline } from '../components/portfolio/timeline.tsx';

type Experience = SiteBundle['experiences'][number];

const experiences: Experience[] = [
  {
    id: 'e2',
    company: 'Brightpath Freight',
    role: 'Senior engineer',
    location: 'Porto',
    startsOn: '2023-01-01',
    endsOn: '2024-06-30',
    summaryMd: '',
  },
  {
    id: 'e1',
    company: 'Northwind Ledger',
    role: 'Engineering lead',
    location: '',
    startsOn: '2021-04-01',
    endsOn: null,
    summaryMd: 'Led the **ledger rewrite**.',
  },
];

const projects: SiteBundle['projects'] = [
  {
    id: 'p1',
    name: 'ledger-check',
    description: 'Reconciles double-entry ledgers.',
    url: 'https://ledger-check.example.test',
    repoUrl: 'https://code.example.test/ines/ledger-check',
    tags: ['postgres', 'typescript'],
  },
  {
    id: 'p2',
    name: '<img src=x onerror=alert(1)>',
    description: '',
    url: 'javascript:alert(1)',
    repoUrl: null,
    tags: [],
  },
];

const card = { coverUrl: null, experienceId: null, publishedAt: '', updatedAt: '' };
const cards: SiteBundle['caseStudies'] = [
  {
    ...card,
    slug: 'billing-rewrite',
    title: 'Rewriting billing without downtime',
    summary: 'Two million invoices moved to a new ledger.',
  },
  { ...card, slug: '../../me?x=1#a', title: '<script>alert(1)</script>', summary: '' },
];

describe('Timeline', () => {
  it('shows current roles first, then the API order, with periods and summaries', () => {
    expect(renderToStaticMarkup(createElement(Timeline, { experiences }))).toBe(
      '<section aria-labelledby="experience" class="mx-auto max-w-3xl px-6 py-8"><h2 id="experience" class="text-2xl font-semibold tracking-tight">Experience</h2><ol class="mt-6 space-y-8 border-l border-neutral-200 pl-6"><li><h3 class="text-lg font-medium break-words">Engineering lead · Northwind Ledger</h3><p class="text-sm text-neutral-500">Apr 2021 – Present</p><div class="mt-2"><div class="space-y-4 leading-7 break-words"><p>Led the <strong>ledger rewrite</strong>.</p></div></div></li><li><h3 class="text-lg font-medium break-words">Senior engineer · Brightpath Freight</h3><p class="text-sm text-neutral-500">Jan 2023 – Jun 2024 · Porto</p></li></ol></section>',
    );
  });

  it('renders hostile roles, companies and summaries inert', () => {
    const hostile: Experience = {
      ...experiences[1],
      role: '<script>alert(1)</script>',
      company: '"><img src=x onerror=alert(1)>',
      summaryMd: '<img src=x onerror=alert(1)> [x](javascript:alert(1))',
    };
    const html = renderToStaticMarkup(createElement(Timeline, { experiences: [hostile] }));
    expect(html).toContain(
      '&lt;script&gt;alert(1)&lt;/script&gt; · &quot;&gt;&lt;img src=x onerror=alert(1)&gt;',
    );
    expect(html).not.toMatch(/<(script|img)|href=/);
  });
});

describe('ProjectList', () => {
  it('shows each project with its tags and only safe links', () => {
    expect(renderToStaticMarkup(createElement(ProjectList, { projects }))).toBe(
      '<section aria-labelledby="projects" class="mx-auto max-w-3xl px-6 py-8"><h2 id="projects" class="text-2xl font-semibold tracking-tight">Projects</h2><ul class="mt-6 grid gap-6 sm:grid-cols-2"><li class="rounded-lg border border-neutral-200 p-4"><h3 class="font-medium break-words">ledger-check</h3><p class="mt-1 text-sm text-neutral-600 break-words">Reconciles double-entry ledgers.</p><ul class="mt-2 flex flex-wrap gap-2 text-xs text-neutral-600"><li class="rounded bg-neutral-100 px-2 py-0.5">postgres</li><li class="rounded bg-neutral-100 px-2 py-0.5">typescript</li></ul><p class="mt-3 flex gap-4 text-sm"><a href="https://ledger-check.example.test" rel="nofollow ugc" class="underline underline-offset-2">Website</a><a href="https://code.example.test/ines/ledger-check" rel="nofollow ugc" class="underline underline-offset-2">Source</a></p></li><li class="rounded-lg border border-neutral-200 p-4"><h3 class="font-medium break-words">&lt;img src=x onerror=alert(1)&gt;</h3><p class="mt-3 flex gap-4 text-sm">Website</p></li></ul></section>',
    );
  });
});

describe('CaseStudyCards', () => {
  it('links each card to its encoded slug', () => {
    expect(renderToStaticMarkup(createElement(CaseStudyCards, { caseStudies: cards }))).toBe(
      '<section aria-labelledby="case-studies" class="mx-auto max-w-3xl px-6 py-8"><h2 id="case-studies" class="text-2xl font-semibold tracking-tight">Case studies</h2><ul class="mt-6 space-y-4"><li><a href="/case-studies/billing-rewrite" class="block rounded-lg border border-neutral-200 p-4 hover:border-neutral-400"><h3 class="font-medium break-words">Rewriting billing without downtime</h3><p class="mt-1 text-sm text-neutral-600">Two million invoices moved to a new ledger.</p></a></li><li><a href="/case-studies/..%2F..%2Fme%3Fx%3D1%23a" class="block rounded-lg border border-neutral-200 p-4 hover:border-neutral-400"><h3 class="font-medium break-words">&lt;script&gt;alert(1)&lt;/script&gt;</h3></a></li></ul></section>',
    );
  });
});

describe('the home sections', () => {
  it('render nothing for an empty list', () => {
    const html = [
      createElement(Timeline, { experiences: [] }),
      createElement(ProjectList, { projects: [] }),
      createElement(CaseStudyCards, { caseStudies: [] }),
    ].map((element) => renderToStaticMarkup(element));
    expect(html).toEqual(['', '', '']);
  });
});
