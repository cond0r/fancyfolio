import { isLinkUrl } from '@fancyfolio/contracts';
import { portfolio } from '@fancyfolio/editor/portfolio';
import { renderDocument } from '@fancyfolio/editor/render';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { views } from '../components/blocks/views.ts';
import { CaseStudyArticle } from '../components/case-study-article.tsx';

const tenantId = '3f6d2a9e-8b1c-4e7a-9d05-6c2b7e1f4a01';
const paragraph = { id: 'note', type: 'paragraph', props: {}, fields: { text: 'Shipped' } };

describe('the host block views', () => {
  it('render the metric and callout of a published document', () => {
    const blocks = [
      { id: 'm', type: 'metric', props: {}, fields: { value: '40%', label: 'Faster builds' } },
      {
        id: 'c',
        type: 'callout',
        props: { tone: 'info' },
        fields: {},
        slots: { body: [paragraph] },
      },
    ];
    const { body, refused } = renderDocument(
      { format: 1, blocks },
      { components: portfolio({ safeSrc: () => false }), views, safeHref: isLinkUrl },
    );
    expect(refused).toBeUndefined();
    expect(renderToStaticMarkup(body)).toBe(
      '<figure class="my-6 rounded-lg border border-neutral-200 p-4"><p class="text-3xl font-semibold">40%</p><figcaption class="text-sm text-neutral-600">Faster builds</figcaption></figure><aside class="my-6 rounded-lg border-l-4 px-4 py-1 [--ff-inset:20px] border-sky-400 bg-sky-50"><p>Shipped</p></aside>',
    );
  });
});

describe('the case-study article', () => {
  it('renders captions only, drops refused links and image sources and logs them', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const marks = { text: [{ type: 'link', from: 0, to: 7, href: 'javascript:alert(1)' }] };
    const image = (id: string, src: string) => ({
      id,
      type: 'image',
      props: { src },
      fields: { caption: id, alt: 'Alt' },
    });
    const blocks = [
      { ...paragraph, fields: { text: '<script>' } },
      { ...paragraph, id: 'link', marks },
      image('Tracker', 'https://tracker.example.test/p.gif'),
      image('Checkout', ''),
    ];
    const study = {
      slug: 'larkspur-checkout',
      title: '',
      summary: '',
      body: { format: 1, blocks },
    };
    expect(renderToStaticMarkup(createElement(CaseStudyArticle, { study, tenantId }))).toContain(
      '<p>&lt;script&gt;</p><figure class="my-6"><figcaption class="text-sm text-neutral-600">Checkout</figcaption></figure></div>',
    );
    expect(error.mock.calls.map(([line]) => JSON.parse(line))).toEqual([
      {
        event: 'document-refused',
        reason: 'invalid',
        blockIds: ['link', 'Tracker'],
        tenantId,
        slug: study.slug,
      },
    ]);
    error.mockRestore();
  });
});
