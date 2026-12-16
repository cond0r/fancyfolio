import { LIMITS, withinFenceLimit } from '@fancyfolio/contracts';
import { remarkDialect, remarkDirectiveAllowlist } from '@fancyfolio/editor/dialect';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Markdown from 'react-markdown';
import rehypeSanitize from 'rehype-sanitize';
import { describe, expect, it, vi } from 'vitest';
import { MarkdownBody } from '../lib/markdown.tsx';
import { safeHref } from '../lib/safe-href.ts';

vi.mock('react-markdown', async (importOriginal) => {
  const original = await importOriginal<typeof import('react-markdown')>();
  return { ...original, default: vi.fn(original.default) };
});

const body = (inner: string) => `<div class="space-y-4 leading-7 break-words">${inner}</div>`;
const pre = (inner: string) =>
  `<pre class="overflow-x-auto rounded-md bg-neutral-100 p-4 text-sm"><code>${inner}</code></pre>`;

function render(source: string): string {
  return renderToStaticMarkup(createElement(MarkdownBody, { source })).replaceAll('>\n<', '><');
}

const fences = ':::a\n'.repeat(LIMITS.markdownFences);
const setext = (length: number) => `${fences}${'a\n=\n'.repeat(length)}`.slice(0, length);

const allowedTags = new Set(['div', 'p', 'a', 'pre', 'code', 'blockquote', 'strong', 'em']);
const allowedAttributes = new Set(['class', 'href', 'rel']);

describe('MarkdownBody', () => {
  it.each([
    [
      'Ratio 3:1 at 10:30, Status:done, Set NODE_ENV:production',
      '<p>Ratio 3:1 at 10:30, Status:done, Set NODE_ENV:production</p>',
    ],
    ['::metric{value="3x"}', '<p>::metric{value=&quot;3x&quot;}</p>'],
    [
      ':::callout\nInside **bold**\n:::',
      '<p>:::callout</p><p>Inside <strong>bold</strong></p><p>:::</p>',
    ],
    [
      'Visit https://example.test or www.example.test',
      '<p>Visit https://example.test or www.example.test</p>',
    ],
    ['# One', '<h1 class="font-semibold tracking-tight text-3xl">One</h1>'],
    ['###### Six', '<h6 class="font-semibold tracking-tight text-base">Six</h6>'],
    [
      '> quoted',
      '<blockquote class="border-l-4 border-neutral-200 pl-4 text-neutral-600"><p>quoted</p></blockquote>',
    ],
    ['- a\n- b', '<ul class="list-disc space-y-1 pl-6"><li>a</li><li>b</li></ul>'],
    ['3. x', '<ol start="3" class="list-decimal space-y-1 pl-6"><li>x</li></ol>'],
    ['```\nconst a = 1;\n```', pre('const a = 1;\n')],
    [
      '| a |\n| - |\n| 1 |',
      '<div class="overflow-x-auto"><table><thead><tr><th>a</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table></div>',
    ],
    ['~~gone~~ and **kept**', '<p><del>gone</del> and <strong>kept</strong></p>'],
    [
      '==marked== :color[red]{tone="red"}',
      '<p><mark>marked</mark> <span class="ff-color-red">red</span></p>',
    ],
    ['![diagram](https://cdn.example.test/d.png)', '<p>diagram</p>'],
    [
      '[notes](https://notes.example.test/a)',
      '<p><a href="https://notes.example.test/a" rel="nofollow ugc" class="underline underline-offset-2">notes</a></p>',
    ],
    ['[x](/dashboard)', '<p>x</p>'],
    ['a <b>x</b> c', '<p>a x c</p>'],
    [
      '<div align="center">\nBuilding payments at Example Co.\n</div>\n\nnext',
      '<p>Building payments at Example Co.</p><p>next</p>',
    ],
    [
      '> <p align="center">Hi, I am Ines <!-- note --></p>',
      '<blockquote class="border-l-4 border-neutral-200 pl-4 text-neutral-600"><p>Hi, I am Ines</p></blockquote>',
    ],
    ['<p align="center">Tom &amp; Jerry &copy; 2026</p>', '<p>Tom &amp; Jerry © 2026</p>'],
    [
      'Text[^1]\n\n[^1]: A note',
      '<p>Text<sup>1</sup></p><section data-footnotes="true" class="footnotes"><h2 class="sr-only">Footnotes</h2><ol class="list-decimal space-y-1 pl-6"><li id="user-content-fn-1"><p>A note </p></li></ol></section>',
    ],
    ['<script>alert(1)</script>', ''],
  ])('renders %j', (source, html) => {
    expect(render(source)).toBe(body(html));
  });

  it.each([
    '<img src=x onerror=alert(1)>',
    'a <img src=x onerror=alert(1)> b',
    '<svg onload=alert(1)><circle r="9"/></svg>',
    '<iframe src="https://tracker.example.test/frame"></iframe>',
    '<a href="javascript:alert(1)">x</a>',
    '<div style="position:fixed;inset:0" onclick="alert(1)">x</div>',
    '<details open ontoggle=alert(1)><summary>x</summary></details>',
    '[x](javascript:alert(1))',
    '[x](JaVaScRiPt:alert(1))',
    '[x](&#106;avascript:alert(1))',
    '[x](&#x6A;avascript&colon;alert(1))',
    '[x](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)',
    '[x](vbscript:msgbox(1))',
    '<javascript:alert(1)>',
    '[x][evil]\n\n[evil]: javascript:alert(1)',
    '![x](javascript:alert(1))',
    '![pixel](https://tracker.example.test/pixel.gif)',
    '[x](https://example.test/ "t\\" onmouseover=\\"alert(1)")',
    '::metric{onclick="alert(1)" href="javascript:alert(1)" style="x"}',
    ':::callout{class="fixed inset-0" id="x"}\n<img src=x onerror=alert(1)>\n:::',
    ':color[x]{tone="red" class="fixed inset-0" onclick="alert(1)"}',
  ])('renders %j inert', (source) => {
    const html = render(source);
    for (const [, tag] of html.matchAll(/<([a-z][^\s/>]*)/gi)) expect(allowedTags).toContain(tag);
    for (const [, key, value] of html.matchAll(/ ([^\s=]+)="([^"]*)"/g)) {
      expect(allowedAttributes).toContain(key);
      if (key === 'href') expect(value).toMatch(/^(https:\/\/|mailto:)/);
    }
  });

  it('sanitizes last, links https and mailto only, checks URLs with safeHref and allows no directive', () => {
    render('x');
    const [options] = vi.mocked(Markdown).mock.lastCall ?? [];
    expect(options?.rehypePlugins?.at(-1)).toEqual([
      rehypeSanitize,
      expect.objectContaining({
        protocols: expect.objectContaining({ href: ['https', 'mailto'] }),
      }),
    ]);
    expect(options?.urlTransform).toBe(safeHref);
    expect(options?.remarkPlugins).toEqual([
      remarkDialect,
      [remarkDirectiveAllowlist, { allow: [] }],
    ]);
  });

  it('renders a home of a 10,000-character bio and 50 summaries of 2,000 within 4x its VPS time', {
    timeout: 120_000,
  }, async ({ annotate }) => {
    const fields = [
      LIMITS.bioMd,
      ...Array.from({ length: LIMITS.experiences }, () => LIMITS.summaryMd),
    ].map(setext);
    expect(fields.every(withinFenceLimit)).toBe(true);
    render('warm');
    const start = performance.now();
    for (const field of fields) render(field);
    const ms = Math.round(performance.now() - start);
    await annotate(`home page: ${ms} ms (VPS 5100 ms, bound 20400 ms)`);
    expect(ms).toBeLessThan(20_400);
  });

  it.each([
    ['19,999 nested quote markers', `${'>'.repeat(19_999)}a`],
    ['9,999 list markers on one line', `${'- '.repeat(9_999)}a`],
    [
      'nested strong emphasis at 20,000 characters',
      `${'*a **a '.repeat(1_428)}b${' a** a*'.repeat(1_428)}`,
    ],
  ])('renders %s as its source in one code block', (_name, source) => {
    expect(render(source)).toBe(body(pre(`${source.replaceAll('>', '&gt;')}\n`)));
  });
});
