'use client';

import { createReactEditor } from '@fancyfolio/editor/react';
import { views } from '../../../components/blocks/views';
import { components, imports } from './components';

export { components, markdownOf, storedOf } from './components';

export const Editor = createReactEditor({
  components,
  views,
  imports,
  insert: [
    { type: 'paragraph', props: {}, label: 'Text' },
    { type: 'heading', props: { level: 1 }, label: 'Heading 1' },
    { type: 'heading', props: { level: 2 }, label: 'Heading 2' },
    { type: 'heading', props: { level: 3 }, label: 'Heading 3' },
    {
      type: 'listItem',
      props: { ordered: false, depth: 0 },
      label: 'Bulleted list',
      iconPath: 'M6.5 4.5h7M6.5 8h7M6.5 11.5h7M3 4.5h.01M3 8h.01M3 11.5h.01',
    },
    {
      type: 'listItem',
      props: { ordered: true, depth: 0 },
      label: 'Numbered list',
      iconPath: 'M6.5 4.5h7M6.5 8h7M6.5 11.5h7M2.5 3.5 3.5 3v3M2.5 10h1.5l-1.5 2h1.5',
    },
    {
      type: 'quote',
      props: {},
      label: 'Quote',
      iconPath: 'M3.5 3.5v9M6.5 5.5h6M6.5 8h6M6.5 10.5h4',
    },
    {
      type: 'code',
      props: {},
      label: 'Code',
      iconPath: 'M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5',
    },
    { type: 'divider', props: {}, label: 'Divider', iconPath: 'M2.5 8h11' },
    {
      type: 'metric',
      props: {},
      label: 'Metric',
      iconPath: 'M3.5 12.5v-3M8 12.5v-9M12.5 12.5v-6',
    },
    {
      type: 'callout',
      props: { tone: 'info' },
      label: 'Callout',
      iconPath: 'M3.5 3.5h9v7h-5l-3 2.5v-2.5h-1zM8 6v1.5',
    },
    {
      type: 'image',
      props: { src: '' },
      label: 'Image',
      iconPath: 'M2.5 3.5h11v9h-11zM2.5 10.5l3-3 3 3 2-2 3 3M10.5 6h.01',
    },
  ],
});
