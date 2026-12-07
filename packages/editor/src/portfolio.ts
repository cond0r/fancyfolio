import { code } from './core/code.ts';
import { divider } from './core/divider.ts';
import { image } from './core/image.ts';
import { list } from './core/list.ts';
import { hasKeys, noProps, schema } from './core/model.ts';
import { quote } from './core/quote.ts';
import type { CalloutProps, Component, NoProps, SafeSrc } from './core/types.ts';

const tones = { info: true, warning: true } satisfies { [T in CalloutProps['tone']]: true };

function isTone(tone: unknown): tone is CalloutProps['tone'] {
  return typeof tone === 'string' && Object.hasOwn(tones, tone);
}

export const metric: Component<'metric', NoProps, 'value' | 'label'> = {
  name: 'metric',
  props: noProps,
  fields: ['value', 'label'],
  labels: { value: 'Metric value', label: 'Metric label' },
  marks: ['value', 'label'],
};

export const callout: Component<'callout', CalloutProps, never, 'body'> = {
  name: 'callout',
  props: schema(
    (value): value is CalloutProps =>
      hasKeys(value, ['tone']) && isTone(Reflect.get(value, 'tone')),
  ),
  fields: [],
  labels: {},
  slots: ['body'],
  settings: [
    {
      prop: 'tone',
      label: 'Tone',
      options: [
        { value: 'info', label: 'Info' },
        { value: 'warning', label: 'Warning' },
      ],
    },
  ],
};

export function portfolio({ safeSrc }: { readonly safeSrc: SafeSrc }) {
  return [list, quote, code, divider, metric, callout, image({ safeSrc })] as const;
}
