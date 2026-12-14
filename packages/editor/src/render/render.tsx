import type { ReactNode } from 'react';
import { fromStored, remainderOf } from '../core/document.ts';
import { marksIn } from '../core/marks.ts';
import { registryOf } from '../core/registry.ts';
import type { AnyComponent, BlockId, Doc, SafeHref } from '../core/types.ts';
import { shipped } from '../react/shipped.ts';
import type { AnyViews, ViewMap } from '../react/types.ts';
import { Raw } from '../react/views.tsx';
import { renderInline } from './inline.tsx';
import type { Rendered, RenderOptions } from './types.ts';

const emptyId = () => 'empty';

function blockNode(doc: Doc, id: BlockId, views: ViewMap, safeHref: SafeHref): ReactNode {
  const block = doc.blocks.get(id);
  if (block === undefined) throw new RangeError(`the doc lists a missing block ${id}`);
  const View = views.get(block.type) ?? Raw;
  const fields = Object.fromEntries(
    Object.entries(block.fields).map(([field, text]) => [
      field,
      renderInline(text, marksIn(block, field), safeHref),
    ]),
  );
  const slots = Object.fromEntries(
    Object.entries(block.slots ?? {}).map(([slot, ids]) => [
      slot,
      ids.map((child) => blockNode(doc, child, views, safeHref)),
    ]),
  );
  return <View key={id} props={block.props} fields={fields} slots={slots} />;
}

export function renderDocument<const P extends readonly AnyComponent[]>(
  stored: unknown,
  options: RenderOptions<P>,
): Rendered;
export function renderDocument(
  stored: unknown,
  {
    components,
    views,
    safeHref,
  }: {
    readonly components: readonly AnyComponent[];
    readonly views: AnyViews;
    readonly safeHref: SafeHref;
  },
): Rendered {
  const registry = registryOf(components, safeHref);
  const all: ViewMap = new Map(Object.entries({ ...shipped, ...views }));
  const body = (doc: Doc) => doc.ids.map((id) => blockNode(doc, id, all, safeHref));
  const restored = fromStored(stored, registry, emptyId);
  if (restored.ok) return { body: body(restored.doc), refused: undefined };
  const rest = remainderOf(stored, restored, registry, emptyId);
  return { body: rest === undefined ? null : body(rest), refused: restored };
}
