import { isLinkUrl } from '@fancyfolio/contracts';
import { portfolio } from '@fancyfolio/editor/portfolio';
import { renderDocument } from '@fancyfolio/editor/render';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { views } from '../components/blocks/views.ts';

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
