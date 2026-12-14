import { isLinkUrl, type StoredDocument } from '@fancyfolio/contracts';
import { fromStored, registryOf, toStored } from '@fancyfolio/editor/document';
import { portfolio } from '@fancyfolio/editor/portfolio';

const registry = registryOf(portfolio({ safeSrc: () => false }), isLinkUrl);

export function storedBody(body: StoredDocument): ReturnType<typeof toStored> | undefined {
  const restored = fromStored(body, registry, () => crypto.randomUUID());
  return restored.ok ? toStored(restored.doc) : undefined;
}
