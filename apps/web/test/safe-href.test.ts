import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LinkView } from '../components/blocks/link.tsx';
import { safeHref } from '../lib/safe-href.ts';

function link(href: string | null | undefined, children: string): string {
  return renderToStaticMarkup(createElement(LinkView, { href, children }));
}

describe('safeHref', () => {
  it('keeps a https href and refuses a hostile or missing one', () => {
    expect(safeHref('https://example.test/')).toBe('https://example.test/');
    expect(safeHref('javascript:alert(1)')).toBeNull();
    expect(safeHref(null)).toBeNull();
    expect(safeHref(undefined)).toBeNull();
  });
});

describe('LinkView', () => {
  it('renders only its children for a refused href', () => {
    expect(link('javascript:alert(1)', 'Docs')).toBe('Docs');
  });

  it('links a safe href with rel nofollow ugc', () => {
    expect(link('https://example.test/', 'Docs')).toBe(
      '<a href="https://example.test/" rel="nofollow ugc" class="underline underline-offset-2">Docs</a>',
    );
  });

  it('renders hostile children as text', () => {
    expect(link('mailto:ines@example.test', '<img src=x onerror=alert(1)>')).toBe(
      '<a href="mailto:ines@example.test" rel="nofollow ugc" class="underline underline-offset-2">&lt;img src=x onerror=alert(1)&gt;</a>',
    );
  });
});
