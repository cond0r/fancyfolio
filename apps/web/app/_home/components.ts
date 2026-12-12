import { isLinkUrl } from '@fancyfolio/contracts';
import { markdownImport, registryOf } from '@fancyfolio/editor';
import { fromStored, toStored } from '@fancyfolio/editor/document';
import { codecs as editorCodecs, fromMarkdown, toMarkdown } from '@fancyfolio/editor/markdown';
import { portfolio } from '@fancyfolio/editor/portfolio';
import type { Codecs, StoredDocument } from '@fancyfolio/editor/types';

const sample = /^\/playground\/[\w-]+\.webp$/;

export const components = portfolio({ safeSrc: (src) => sample.test(src) });

export const codecs: Codecs<typeof components> = editorCodecs;

const registry = registryOf(components, isLinkUrl);

export const imports = [markdownImport({ registry, codecs })];

export function storedOf(markdown: string): StoredDocument {
  let next = 0;
  return toStored(fromMarkdown(markdown, { registry, codecs, newId: () => `b${next++}` }));
}

export function markdownOf(stored: StoredDocument): string {
  const restored = fromStored(stored, registry, () => 'empty');
  const exported = restored.ok ? toMarkdown(restored.doc, { registry, codecs }) : restored;
  if (!exported.ok) throw new Error(`export refused: ${exported.reason}`);
  return exported.markdown;
}
