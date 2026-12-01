import {
  type CalloutProps,
  calloutProps,
  type MetricProps,
  metricProps,
} from '@fancyfolio/contracts/blocks';
import {
  code,
  containerDirective,
  divider,
  image,
  leafDirective,
  list,
  quote,
} from '@fancyfolio/editor';
import { codecs as editorCodecs } from '@fancyfolio/editor/markdown';
import type { Codecs, Component } from '@fancyfolio/editor/types';

export const metric: Component<'metric', MetricProps, 'value' | 'label'> = {
  name: 'metric',
  props: metricProps,
  fields: ['value', 'label'],
  labels: { value: 'Metric value', label: 'Metric label' },
  marks: ['value', 'label'],
};

export const callout: Component<'callout', CalloutProps, never, 'body'> = {
  name: 'callout',
  props: calloutProps,
  fields: [],
  labels: {},
  slots: ['body'],
};

const sample = /^\/playground\/[\w-]+\.webp$/;

export const components = [
  list,
  quote,
  code,
  divider,
  metric,
  callout,
  image({ safeSrc: (src) => sample.test(src) }),
] as const;

const calloutCodec = containerDirective({
  name: 'callout',
  props: calloutProps,
  keys: ['tone'],
  attributes: [],
  slot: 'body',
});

export const codecs: Codecs<typeof components> = {
  ...editorCodecs,
  metric: leafDirective({
    name: 'metric',
    props: metricProps,
    keys: [],
    attributes: ['value', 'label'],
    inline: ['value', 'label'],
  }),
  callout: {
    ...calloutCodec,
    read(node) {
      const read = calloutCodec.read(node);
      if (read?.slots?.body.length !== 0) return read;
      return { ...read, slots: { body: [{ type: 'paragraph', children: [] }] } };
    },
  },
};
