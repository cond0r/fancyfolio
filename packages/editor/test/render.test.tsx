import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Mark } from '../src/core/types.ts';
import { portfolio } from '../src/portfolio.ts';
import { renderInline } from '../src/render/inline.tsx';
import { renderDocument } from '../src/render/render.tsx';
import format1 from './fixtures/format-1.json' with { type: 'json' };
import { safeHref } from './generate.ts';

const tenant = 'https://blob.example.test/tenants/t1/';
const components = portfolio({ safeSrc: (src) => src.startsWith(tenant) });
const render = (blocks: readonly unknown[]) =>
  renderDocument(
    { format: 1, blocks },
    {
      components,
      safeHref,
      views: {
        metric: ({ fields }) => <figure>{fields.value}</figure>,
        callout: ({ slots }) => <aside>{slots.body}</aside>,
      },
    },
  );
const markup = (blocks: readonly unknown[]) => renderToStaticMarkup(render(blocks).body);
const text = (id: string, value: string) => ({
  id,
  type: 'paragraph',
  props: {},
  fields: { text: value },
});

describe('the published renderer', () => {
  it.each([
    [
      'a paragraph with its text escaped',
      text('p', '<script>alert(1)</script>'),
      '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>',
    ],
    [
      'a heading at its level',
      { id: 'h', type: 'heading', props: { level: 3 }, fields: { text: 'Title' } },
      '<h3>Title</h3>',
    ],
    [
      'a list item',
      { id: 'l', type: 'listItem', props: { ordered: true, depth: 1 }, fields: { text: 'Step' } },
      '<div data-ff-list="ordered" data-depth="1">Step</div>',
    ],
    [
      'a quote around its slot',
      { id: 'q', type: 'quote', props: {}, fields: {}, slots: { body: [text('s', 'Said')] } },
      '<blockquote><p>Said</p></blockquote>',
    ],
    [
      'a code block',
      { id: 'c', type: 'code', props: {}, fields: { language: 'ts', text: 'let a = 1;' } },
      '<div><div>ts</div><pre><code>let a = 1;</code></pre></div>',
    ],
    ['a divider', { id: 'd', type: 'divider', props: {}, fields: {} }, '<hr/>'],
    [
      'an image',
      {
        id: 'i',
        type: 'image',
        props: { src: `${tenant}a.webp` },
        fields: { caption: 'Cap', alt: 'Alt' },
      },
      `<link rel="preload" as="image" href="${tenant}a.webp"/><figure><img src="${tenant}a.webp" alt=""/><output data-ff-upload="" aria-live="polite"></output><figcaption>Cap</figcaption><div>Alt</div></figure>`,
    ],
    [
      'a raw block as preformatted text',
      { id: 'r', type: 'raw', props: {}, fields: { text: '| a |\n| - |' } },
      '<pre>| a |\n| - |</pre>',
    ],
  ])('renders %s', (_name, block, expected) => {
    expect(render([block]).refused).toBeUndefined();
    expect(markup([block])).toBe(expected);
  });

  it('renders every mark with the editor field tags and a safe link as an anchor', () => {
    const marked = format1.blocks.find((block) => block.id === 'marks');
    expect(markup([marked])).toBe(
      '<p><strong>Bold</strong> <em>italic</em> <s>struck</s> <code>code</code> <a href="https://example.test/case" rel="nofollow ugc" data-ff-link="">link</a> <mark>marked</mark> <span data-ff-color="red">red</span> <span data-ff-color="orange">orange</span> <span data-ff-color="green">green</span> <span data-ff-color="blue">blue</span> <span data-ff-color="purple">purple</span></p>',
    );
  });

  it.each([
    [
      'nests a mark inside a link',
      'Bold link',
      [
        { type: 'bold', from: 0, to: 4 },
        { type: 'link', from: 0, to: 9, href: 'https://example.test/' },
      ],
      '<a href="https://example.test/" rel="nofollow ugc" data-ff-link=""><strong>Bold</strong> link</a>',
    ],
    [
      'renders a link failing safeHref as text',
      'click',
      [{ type: 'link', from: 0, to: 5, href: 'javascript:alert(1)' }],
      'click',
    ],
  ] satisfies [string, string, Mark[], string][])('%s', (_name, value, marks, expected) => {
    expect(renderToStaticMarkup(renderInline(value, marks, safeHref))).toBe(expected);
  });

  it.each([
    [
      'skips refused blocks and renders their neighbours',
      [
        text('kept', 'Kept'),
        { id: 'bad', type: 'heading', props: { level: 7 }, fields: { text: 'Seven' } },
        text('after', 'After'),
        {
          id: 'q',
          type: 'quote',
          props: {},
          fields: {},
          slots: { body: [text('said', 'Said'), { ...text('odd', 'Odd'), type: 'nope' }] },
        },
      ],
      '<p>Kept</p><p>After</p><blockquote><p>Said</p></blockquote>',
      { ok: false, reason: 'invalid', blockIds: ['bad', 'odd'] },
    ],
    [
      'renders no body over the size limit',
      [text('long', 'a'.repeat(20_001))],
      '',
      { ok: false, reason: 'size', cap: 'text', blockIds: [] },
    ],
  ])('%s', (_name, blocks, expected, refused) => {
    expect(render(blocks).refused).toEqual(refused);
    expect(markup(blocks)).toBe(expected);
  });
});
