import type { Html, Nodes, Root, RootContent } from 'mdast';
import { marksFor } from '../core/marks.ts';
import { docOf, isCanonicalText, isRaw, sameJson } from '../core/model.ts';
import { admits } from '../core/ops.ts';
import { builtins, fieldsFor, propsFor } from '../core/registry.ts';
import type {
  Beside,
  Block,
  BlockId,
  Doc,
  Edge,
  Edges,
  Fields,
  Mark,
  Marks,
  Part,
  Read,
  Reading,
  Registered,
  Registry,
  SaveResult,
  Source,
  Sourced,
  Unit,
  Verdict,
  Written,
} from '../core/types.ts';
import { parseMarkdown, stringifyMarkdown } from '../dialect.ts';
import { codecs } from './codecs.ts';
import type {
  AnyCodec,
  AnyCodecs,
  Codec,
  Coded,
  FromMarkdown,
  RunCodec,
  ToMarkdown,
} from './types.ts';

export { codecs } from './codecs.ts';

const sourced = new WeakMap<Source, Sourced>();
const rawShapes = new WeakMap<
  Block,
  { readonly types: readonly string[]; readonly edges: Edges }
>();
const canonicals = new WeakMap<Block, string>();
const none: Edge = () => undefined;

function matchOf(node: RootContent): string {
  if (node.type === 'leafDirective' || node.type === 'containerDirective') {
    return `${node.type}:${node.name}`;
  }
  const [only, ...rest] = node.type === 'paragraph' ? node.children : [];
  return only?.type === 'image' && rest.length === 0 ? 'image' : node.type;
}

function refused(reason: string): never {
  throw new RangeError(reason);
}

function marksOf(
  registry: Registry,
  component: Registered,
  fields: Fields,
  read: { readonly [field: string]: readonly Mark[] | undefined } = {},
): Marks | undefined {
  const entries = Object.entries(read).flatMap(([field, marks = []]) => {
    const text = Object.hasOwn(fields, field) ? fields[field] : '';
    const kept = marksFor(registry, component, field, text, marks, refused);
    return kept.length > 0 ? [[field, kept] as const] : [];
  });
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

function checked(
  component: Registered,
  read: {
    readonly props: unknown;
    readonly fields: unknown;
    readonly marks?: { readonly [field: string]: readonly Mark[] | undefined };
  },
  registry: Registry,
): Reading | undefined {
  const props = propsFor(component, read.props);
  const fields = fieldsFor(component, read.fields);
  if (props === undefined || fields === undefined || !admits(component, fields)) return undefined;
  const marks = marksOf(registry, component, fields, read.marks);
  return { type: component.name, props, fields, ...(marks && { marks }) };
}

function itemsOf(nodes: readonly RootContent[], registry: Coded): Reading[] | undefined {
  const items: Reading[] = [];
  for (const node of nodes) {
    const found = registry.matches.get(matchOf(node));
    if (found === undefined || found.codec.match !== 'list') return undefined;
    const { component, codec } = found;
    try {
      for (const read of codec.read(node) ?? []) {
        const item = checked(component, read, registry);
        if (item === undefined) return undefined;
        items.push(item);
      }
    } catch {
      return undefined;
    }
    if (items.length === 0) return undefined;
  }
  return items;
}

function readingsOf(node: RootContent, registry: Coded): Reading[] | undefined {
  if (registry.matches.get(matchOf(node))?.codec.match === 'list') {
    return itemsOf([node], registry);
  }
  const read = modelled(node, registry, true);
  return read && [read];
}

function modelled(
  node: RootContent | undefined,
  registry: Coded,
  nested = false,
): Reading | undefined {
  if (node === undefined) return undefined;
  const found = registry.matches.get(matchOf(node));
  if (found === undefined || found.codec.match === 'list') return undefined;
  const { component, codec } = found;
  const names = component.slots ?? [];
  if (nested && names.length > 0) return undefined;
  try {
    const read = codec.read(node);
    if (read === undefined) return undefined;
    const kind = checked(component, read, registry);
    if (kind === undefined || names.length === 0) return kind;
    const slots: [string, Reading[]][] = [];
    for (const name of names) {
      const nodes =
        read.slots !== undefined && Object.hasOwn(read.slots, name) ? read.slots[name] : undefined;
      if (!Array.isArray(nodes)) return undefined;
      const children: Reading[] = [];
      for (const child of nodes) {
        const each = readingsOf(child, registry);
        if (each === undefined) return undefined;
        children.push(...each);
      }
      slots.push([name, children]);
    }
    return { ...kind, slots: Object.fromEntries(slots) };
  } catch {
    return undefined;
  }
}

function blockOf({ slots: _slots, ...read }: Reading, id: BlockId): Block {
  return { id, ...read };
}

function blocksOf(read: Reading, nextId: () => BlockId): Block[] {
  const block = blockOf(read, nextId());
  const { slots } = read;
  if (slots === undefined) return [block];
  const children: Block[] = [];
  const listed = Object.entries(slots).map(([name, reads]) => {
    const made = reads.map((each) => blockOf(each, nextId()));
    children.push(...made);
    return [name, made.map((child) => child.id)];
  });
  return [{ ...block, slots: Object.fromEntries(listed) }, ...children];
}

function childrenOf(block: Block, slot: string, doc: Doc): Block[] {
  return (block.slots?.[slot] ?? []).map((id) => {
    const child = doc.blocks.get(id);
    if (child === undefined) throw new Error(`block ${id} is missing`);
    return child;
  });
}

function isBlank(markdown: string): boolean {
  return /^[\t\n ]*$/.test(markdown);
}

function rawBlock(id: BlockId, text: string): Block {
  return { id, type: 'raw', props: {}, fields: { text } };
}

function codecOf(block: Block, registry: Coded): Codec<unknown, string, string> {
  const codec = registry.codecs.get(block.type);
  if (codec === undefined || codec.match === 'list') {
    throw new Error(`block type ${block.type} has no markdown codec of its own`);
  }
  return codec;
}

function runCodecOf(type: string, registry: Coded): RunCodec<unknown, string> | undefined {
  const codec = registry.codecs.get(type);
  return codec?.match === 'list' ? codec : undefined;
}

function unitsOf(blocks: readonly Block[], registry: Coded): Unit[] {
  const units: Unit[] = [];
  for (let at = 0; at < blocks.length; ) {
    const head = blocks[at];
    const codec = runCodecOf(head.type, registry);
    if (codec === undefined) {
      units.push({ head });
      at += 1;
      continue;
    }
    let end = at + 1;
    while (end < blocks.length && blocks[end].type === head.type) end += 1;
    for (const run of codec.runs(blocks.slice(at, end))) {
      units.push({ head: blocks[at], run });
      at += run.length;
    }
  }
  return units;
}

function span(node: Nodes): { start: number; end: number } {
  const { start, end } = node.position ?? {};
  if (start?.offset === undefined || end?.offset === undefined) {
    throw new Error(`markdown node ${node.type} has no source position`);
  }
  return { start: start.offset, end: end.offset };
}

function markerOf(node: RootContent | undefined, markdown: string): string | undefined {
  if (node?.type !== 'list') return undefined;
  const { start } = span(node);
  return node.ordered ? /^\d+([.)])/.exec(markdown.slice(start, start + 10))?.[1] : markdown[start];
}

function edgesOf(nodes: readonly RootContent[], markdown: string): Edges {
  return { first: markerOf(nodes[0], markdown), last: markerOf(nodes.at(-1), markdown) };
}

function sameKind(list: RootContent, next: RootContent): boolean {
  return list.type === 'list' && next.type === 'list' && !list.ordered === !next.ordered;
}

function isGuarded(tree: Root): boolean {
  const [only] = tree.children;
  return tree.children.length === 1 && only?.type === 'code' && !!only.data?.dialectFallback;
}

function uniqueIds(newId: () => BlockId): () => BlockId {
  const issued = new Set<BlockId>();
  return () => {
    const id = newId();
    if (id === '' || issued.has(id)) {
      throw new RangeError('load refused: newId returned an empty or repeated id');
    }
    issued.add(id);
    return id;
  };
}

function coded(registry: Registry, given: AnyCodecs): Coded {
  const all: AnyCodecs = { ...codecs, ...given };
  const byType = new Map<string, AnyCodec>();
  const matches = new Map<string, { component: Registered; codec: AnyCodec }>();
  for (const component of registry.components.values()) {
    if (isRaw(component.name)) continue;
    const codec = Object.hasOwn(all, component.name) ? all[component.name] : undefined;
    if (codec === undefined) throw new RangeError(`component ${component.name} has no codec`);
    if (matches.has(codec.match)) {
      throw new RangeError(`markdown ${codec.match} is read by two components`);
    }
    byType.set(component.name, codec);
    matches.set(codec.match, { component, codec });
  }
  return { ...registry, codecs: byType, matches };
}

export function fromMarkdown(
  markdown: string,
  { registry = builtins, codecs: given = {}, newId }: FromMarkdown,
): Doc {
  return loaded(markdown, newId, coded(registry, given));
}

function loaded(markdown: string, newId: () => BlockId, registry: Coded): Doc {
  const nextId = uniqueIds(newId);
  const lf = markdown.replace(/\r\n?/g, '\n');
  if (!isCanonicalText(lf)) throw new RangeError('load refused: the body is not canonical text');
  const body = lf.replace(/^\uFEFF/, '');
  const tree = parseMarkdown(lf);
  if (isGuarded(tree)) {
    const block = rawBlock(nextId(), body);
    const source: Source = { markdown: body, afterId: null, gap: '', trailing: '' };
    return docOf([block], new Map([[block.id, source]]));
  }
  const blocks: Block[] = [];
  const all: Block[] = [];
  const sources = new Map<BlockId, Source>();
  const nodes = tree.children;
  let end = 0;
  let afterId: BlockId | null = null;
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    const lineStart = Math.max(end, body.lastIndexOf('\n', span(node).start - 1) + 1);
    const items = itemsOf([node], registry);
    let last = node;
    while (items !== undefined && index + 1 < nodes.length) {
      const next = nodes[index + 1];
      const more = sameKind(node, next) ? itemsOf([next], registry) : undefined;
      if (more === undefined) break;
      items.push(...more);
      last = next;
      index += 1;
    }
    const stop = span(last).end;
    const slice = body.slice(lineStart, stop);
    const read = items === undefined ? modelled(node, registry) : undefined;
    const [block, ...children] =
      items?.map((each) => blockOf(each, nextId())) ??
      (read === undefined ? [rawBlock(nextId(), slice)] : blocksOf(read, nextId));
    if (block === undefined) throw new Error('a markdown node has no block');
    const source: Source = {
      markdown: slice,
      afterId,
      gap: body.slice(end, lineStart),
      ...(index === nodes.length - 1 && { trailing: body.slice(stop) }),
    };
    const edges = edgesOf([node, last], body);
    sourced.set(source, { read: read ?? null, ...(items && { items }), edges });
    if (items === undefined && read === undefined) {
      rawShapes.set(block, { types: [node.type], edges });
    }
    const top = items === undefined ? [block] : [block, ...children];
    blocks.push(...top);
    all.push(block, ...children);
    sources.set(block.id, source);
    afterId = block.id;
    end = stop;
  }
  if (blocks.length === 0) {
    return docOf([{ id: nextId(), type: 'paragraph', props: {}, fields: { text: '' } }]);
  }
  return {
    ids: blocks.map((block) => block.id),
    blocks: new Map(all.map((b) => [b.id, b])),
    sources,
  };
}

function slotUnits(block: Block, slot: string, doc: Doc, registry: Coded): Unit[] {
  return unitsOf(childrenOf(block, slot, doc), registry).filter(
    (unit) => unit.run !== undefined || !isBlank(canonical(unit.head, doc, registry)),
  );
}

function slotMarkdown(block: Block, slot: string, doc: Doc, registry: Coded): Html[] {
  const units = slotUnits(block, slot, doc, registry);
  let edge = none;
  return units.map(({ head, run }, index): Html => {
    const each =
      run === undefined
        ? { markdown: canonical(head, doc, registry), verbatim: false, last: lastEdge(head) }
        : runWriting(
            run,
            undefined,
            false,
            beside(edge, units, index, doc, registry),
            doc,
            registry,
          );
    edge = each.last;
    return { type: 'html', value: each.markdown };
  });
}

function written(block: Block, doc: Doc, registry: Coded): string {
  const slots = Object.fromEntries(
    Object.keys(block.slots ?? {}).map((slot) => [slot, slotMarkdown(block, slot, doc, registry)]),
  );
  const node = codecOf(block, registry).write(block, slots);
  const markdown = stringifyMarkdown({ type: 'root', children: [node] }).replace(/\n$/, '');
  return node.type === 'paragraph' || node.type === 'heading'
    ? markdown.replace(/(?<=::):/g, '\\:')
    : markdown;
}

function matches(read: Read | undefined, block: Block, doc: Doc, registry: Coded): boolean {
  if (
    read == null ||
    read.type !== block.type ||
    !sameJson(read.props, block.props) ||
    !sameJson(read.fields, block.fields) ||
    !sameJson(read.marks ?? {}, block.marks ?? {})
  ) {
    return false;
  }
  const slots = Object.keys(block.slots ?? {});
  if (slots.length !== Object.keys(read.slots ?? {}).length) return false;
  return slots.every((slot) => {
    const reads = (
      read.slots !== undefined && Object.hasOwn(read.slots, slot) ? read.slots[slot] : []
    ).filter(
      (each) =>
        runCodecOf(each.type, registry) !== undefined ||
        !isBlank(written(blockOf(each, ''), doc, registry)),
    );
    const children = slotUnits(block, slot, doc, registry).flatMap(
      ({ head, run }) => run ?? [head],
    );
    return sameItems(reads, children, doc, registry);
  });
}

function sameItems(
  reads: readonly Reading[],
  blocks: readonly Block[],
  doc: Doc,
  registry: Coded,
): boolean {
  return (
    reads.length === blocks.length &&
    blocks.every((block, index) => matches(reads[index], block, doc, registry))
  );
}

function readsBack(
  block: Block,
  nodes: readonly RootContent[],
  doc: Doc,
  registry: Coded,
): boolean {
  return matches(
    nodes.length === 1 ? modelled(nodes[0], registry) : undefined,
    block,
    doc,
    registry,
  );
}

function runReadsBack(
  run: readonly Block[],
  nodes: readonly RootContent[],
  doc: Doc,
  registry: Coded,
): boolean {
  const items = itemsOf(nodes, registry);
  return items !== undefined && sameItems(items, run, doc, registry);
}

function canonical(block: Block, doc: Doc, registry: Coded): string {
  if (isRaw(block.type)) return block.fields.text;
  const container = block.slots !== undefined;
  const cached = container ? undefined : canonicals.get(block);
  if (cached !== undefined) return cached;
  const markdown = written(block, doc, registry);
  const chosen =
    markdown === '' || readsBack(block, parseMarkdown(markdown).children, doc, registry)
      ? markdown
      : (codecOf(block, registry).escaped?.(block) ?? markdown);
  if (!container) canonicals.set(block, chosen);
  return chosen;
}

function relisted(markdown: string, [before, after]: readonly (string | undefined)[]) {
  const markers = /^\d/.test(markdown) ? ['.', ')'] : ['-', '*', '+'];
  const marker = markers.find((each) => each !== before && each !== after) ?? markers[0];
  const markdownAt = (_: string, digits: string) => digits + marker;
  return { markdown: markdown.replace(/^(\d*)[-.](?= |$)/gm, markdownAt), marker };
}

function runWritten(
  run: readonly Block[],
  avoid: readonly (string | undefined)[],
  escaped: boolean,
  doc: Doc,
  registry: Coded,
): { markdown: string; marker: string } {
  const codec = runCodecOf(run[0]?.type ?? '', registry);
  if (codec === undefined) throw new Error('a list run has no run codec');
  const plain = relisted(codec.write(run, escaped), avoid);
  if (escaped || runReadsBack(run, parseMarkdown(plain.markdown).children, doc, registry)) {
    return plain;
  }
  return relisted(codec.write(run, true), avoid);
}

function absorbed(edge: Edge, markdown: string): boolean {
  return /^[\t ]/.test(markdown) && edge() !== undefined;
}

function clashes(edge: string | undefined, marker: string | undefined): boolean {
  return edge !== undefined && edge === marker;
}

function runWriting(
  run: readonly Block[],
  source: Source | undefined,
  escaped: boolean,
  { before, after, lead }: Beside,
  doc: Doc,
  registry: Coded,
): Written {
  if (source !== undefined && !escaped) {
    const { items, edges } = sourcedOf(source, registry);
    if (
      items !== undefined &&
      !clashes(before(), edges.first) &&
      !clashes(after(), edges.last) &&
      !absorbed(lead, source.markdown) &&
      sameItems(items, run, doc, registry)
    ) {
      return { markdown: source.markdown, verbatim: true, last: () => edges.last };
    }
  }
  const { markdown, marker } = runWritten(run, [before(), after()], escaped, doc, registry);
  return { markdown, verbatim: false, last: () => marker };
}

function lastEdge(block: Block): Edge {
  return isRaw(block.type) ? () => rawShape(block).edges.last : none;
}

function nextEdge(units: readonly Unit[], index: number, doc: Doc, registry: Coded): Edge {
  for (let at = index + 1; at < units.length; at += 1) {
    const { head, run } = units[at];
    if (run !== undefined || head.slots !== undefined) return none;
    if (isRaw(head.type)) {
      if (!isBlank(head.fields.text)) return () => rawShape(head).edges.first;
    } else if (!isBlank(canonical(head, doc, registry))) {
      return none;
    }
  }
  return none;
}

function beside(
  before: Edge,
  units: readonly Unit[],
  index: number,
  doc: Doc,
  registry: Coded,
  lead = before,
): Beside {
  return { before, after: nextEdge(units, index, doc, registry), lead };
}

function alone(markdown: string): string {
  // the parser drops a BOM only at the start of the body, where save never writes one
  return markdown.startsWith('﻿') ? `\n${markdown}` : markdown;
}

function sourcedOf(source: Source, registry: Coded): Sourced {
  const known = sourced.get(source);
  if (known !== undefined) return known;
  const markdown = alone(source.markdown);
  const nodes = parseMarkdown(markdown).children;
  const read = (nodes.length === 1 ? modelled(nodes[0], registry) : undefined) ?? null;
  const items = itemsOf(nodes, registry);
  const found = { read, ...(items && { items }), edges: edgesOf(nodes, markdown) };
  sourced.set(source, found);
  return found;
}

function rawShape(block: Block) {
  const known = rawShapes.get(block);
  if (known !== undefined) return known;
  const markdown = alone(block.fields.text);
  const nodes = parseMarkdown(markdown).children;
  const shape = { types: nodes.map((node) => node.type), edges: edgesOf(nodes, markdown) };
  rawShapes.set(block, shape);
  return shape;
}

function writing(
  block: Block,
  source: Source | undefined,
  escaping: boolean,
  doc: Doc,
  registry: Coded,
): { markdown: string; verbatim: boolean } {
  if (isRaw(block.type)) {
    return { markdown: block.fields.text, verbatim: block.fields.text === source?.markdown };
  }
  const escaped = escaping ? codecOf(block, registry).escaped?.(block) : undefined;
  if (escaped !== undefined) return { markdown: escaped, verbatim: false };
  if (source !== undefined && matches(sourcedOf(source, registry).read, block, doc, registry)) {
    return { markdown: source.markdown, verbatim: true };
  }
  return { markdown: canonical(block, doc, registry), verbatim: false };
}

function settled(
  block: Block,
  { markdown, verbatim }: { markdown: string; verbatim: boolean },
  before: Edge,
  doc: Doc,
  registry: Coded,
): Written {
  if (verbatim && !isRaw(block.type) && absorbed(before, markdown)) {
    return { markdown: canonical(block, doc, registry), verbatim: false, last: none };
  }
  return { markdown, verbatim, last: lastEdge(block) };
}

function gapBefore(
  before: Part | undefined,
  source: Source | undefined,
  verbatim: boolean,
): string {
  if (before === undefined) return source?.afterId === null ? source.gap : '';
  if (source === undefined) return '\n\n';
  const kept = /\n[\t ]*\n/.test(source.gap) || (before.verbatim && verbatim);
  return source.afterId === before.block.id && kept ? source.gap : '\n\n';
}

function layout(
  doc: Doc,
  escaping: ReadonlySet<BlockId>,
  registry: Coded,
): { parts: Part[]; exact: boolean; trailing: string | undefined } {
  const units = unitsOf(
    doc.ids.map((id) => {
      const block = doc.blocks.get(id);
      if (block === undefined) throw new Error(`block ${id} is missing`);
      return block;
    }),
    registry,
  );
  const parts: Part[] = [];
  let exact = true;
  let previous: BlockId | null = null;
  let edge = none;
  for (const [index, { head, run }] of units.entries()) {
    const source = doc.sources.get(head.id);
    const escaped = escaping.has(head.id);
    const prior = parts.at(-1);
    const lead = prior?.verbatim && source?.afterId === prior.block.id ? none : edge;
    const { markdown, verbatim, last } =
      run === undefined
        ? settled(head, writing(head, source, escaped, doc, registry), lead, doc, registry)
        : runWriting(
            run,
            source,
            escaped,
            beside(edge, units, index, doc, registry, lead),
            doc,
            registry,
          );
    exact &&= verbatim && source?.afterId === previous;
    previous = head.id;
    if (isBlank(markdown)) continue;
    edge = last;
    const gap = gapBefore(parts.at(-1), source, verbatim);
    const bom = gap === '' && markdown.startsWith('﻿');
    parts.push({ block: head, gap: bom ? '\n' : gap, markdown, verbatim, ...(run && { run }) });
  }
  return { parts, exact, trailing: doc.sources.get(units.at(-1)?.head.id ?? '')?.trailing };
}

function joined(parts: readonly Part[], trailing: string | undefined): string {
  const body = parts.map((part) => part.gap + part.markdown).join('');
  if (trailing !== undefined) return body + trailing;
  return body === '' || body.endsWith('\n') ? body : `${body}\n`;
}

function placed(parts: readonly Part[], tree: Root): RootContent[][] | BlockId {
  let at = 0;
  const bounds = parts.map((part) => {
    const start = at + part.gap.length;
    at = start + part.markdown.length;
    return { start, end: at };
  });
  const found: RootContent[][] = parts.map(() => []);
  let index = 0;
  let floor = 0;
  for (const node of tree.children) {
    const { end } = span(node);
    const start = Math.max(floor, span(node).start);
    floor = end;
    while ((bounds[index + 1]?.start ?? Number.POSITIVE_INFINITY) <= start) index += 1;
    const bound = bounds[index];
    if (start < bound.start) return parts[index].block.id;
    if (end > bound.end) {
      const reached = bounds.findLastIndex((each) => each.start < end);
      return parts[Math.min(Math.max(reached, index + 1), parts.length - 1)].block.id;
    }
    found[index].push(node);
  }
  return found;
}

function verdict(
  parts: readonly Part[],
  trailing: string | undefined,
  doc: Doc,
  registry: Coded,
): Verdict {
  const markdown = joined(parts, trailing);
  if (parts.length === 0) return { ok: true, markdown };
  const tree = parseMarkdown(markdown);
  if (isGuarded(tree)) {
    const [only] = parts;
    return parts.length === 1 && only !== undefined && isRaw(only.block.type)
      ? { ok: true, markdown }
      : { ok: false, reason: 'guard' };
  }
  const found = placed(parts, tree);
  if (typeof found === 'string') return { ok: false, reason: 'misread', blockId: found };
  const unread = new Set<BlockId>();
  for (const [index, { block, run }] of parts.entries()) {
    const nodes = found[index];
    if (!isRaw(block.type)) {
      const back =
        run === undefined
          ? readsBack(block, nodes, doc, registry)
          : runReadsBack(run, nodes, doc, registry);
      if (!back) unread.add(block.id);
      continue;
    }
    const { types } = rawShape(block);
    if (nodes.length !== types.length || nodes.some((node, at) => node.type !== types[at])) {
      return { ok: false, reason: 'misread', blockId: block.id };
    }
  }
  return unread.size === 0 ? { ok: true, markdown } : { ok: false, reason: 'unread', ids: unread };
}

export function toMarkdown(
  doc: Doc,
  { registry = builtins, codecs: given = {} }: ToMarkdown = {},
): SaveResult {
  return saved(doc, coded(registry, given));
}

function saved(doc: Doc, registry: Coded): SaveResult {
  const { parts, exact, trailing } = layout(doc, new Set(), registry);
  if (exact && trailing !== undefined) return { ok: true, markdown: joined(parts, trailing) };
  const first = verdict(parts, trailing, doc, registry);
  if (first.ok || first.reason !== 'unread') return first;
  const second = verdict(layout(doc, first.ids, registry).parts, trailing, doc, registry);
  if (second.ok || second.reason !== 'unread') return second;
  const [blockId] = second.ids;
  return { ok: false, reason: 'misread', blockId };
}
