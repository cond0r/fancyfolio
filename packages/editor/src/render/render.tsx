import type { ReactNode } from 'react';
import { fromStored } from '../core/document.ts';
import { marksIn } from '../core/marks.ts';
import { isRecord } from '../core/model.ts';
import { registryOf } from '../core/registry.ts';
import type { AnyComponent, BlockId, Doc, SafeHref } from '../core/types.ts';
import type { AnyViews, ViewMap } from '../react/types.ts';
import { builtins, Code, Divider, Image, ListItem, Quote, Raw, viewsOf } from '../react/views.tsx';
import { renderInline } from './inline.tsx';
import type { Rendered, RenderOptions, Shipped } from './types.ts';

const shipped: AnyViews = {
  ...builtins,
  ...viewsOf<Shipped>({
    listItem: ListItem,
    quote: Quote,
    code: Code,
    divider: Divider,
    image: Image,
  }),
};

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

function without(list: unknown, ids: readonly BlockId[]): unknown {
  if (!Array.isArray(list)) return list;
  return list
    .filter(
      (block: unknown) =>
        !(isRecord(block) && typeof block.id === 'string' && ids.includes(block.id)),
    )
    .map((block: unknown) => {
      if (!isRecord(block) || !isRecord(block.slots)) return block;
      const slots = Object.entries(block.slots).map(([slot, children]) => [
        slot,
        without(children, ids),
      ]);
      return { ...block, slots: Object.fromEntries(slots) };
    });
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
  const rest =
    restored.reason === 'invalid' && isRecord(stored)
      ? fromStored(
          { ...stored, blocks: without(stored.blocks, restored.blockIds) },
          registry,
          emptyId,
        )
      : undefined;
  return { body: rest?.ok ? body(rest.doc) : null, refused: restored };
}
