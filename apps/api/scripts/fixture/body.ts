import { isLinkUrl } from '@fancyfolio/contracts';
import { registryOf } from '@fancyfolio/editor';
import { fromStored, toStored } from '@fancyfolio/editor/document';
import { codecs, fromMarkdown } from '@fancyfolio/editor/markdown';
import { portfolio } from '@fancyfolio/editor/portfolio';
import type { StoredDocument } from '@fancyfolio/editor/types';

const registry = registryOf(portfolio({ safeSrc: () => false }), isLinkUrl);

export function storedBody(markdown: string): StoredDocument {
  let next = 0;
  const newId = () => `b${next++}`;
  const built = toStored(fromMarkdown(markdown, { registry, codecs, newId }));
  const restored = fromStored(built, registry, newId);
  if (!restored.ok) throw new Error(`the stored body was refused: ${restored.reason}`);
  return toStored(restored.doc);
}
