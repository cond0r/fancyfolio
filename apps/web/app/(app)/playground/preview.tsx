import { isLinkUrl } from '@fancyfolio/contracts';
import '@fancyfolio/editor/content.css';
import { renderDocument } from '@fancyfolio/editor/render';
import type { StoredDocument } from '@fancyfolio/editor/types';
import { views } from '../../../components/blocks/views';
import { components } from './components';

export function DocumentPreview({ doc }: { readonly doc: StoredDocument }) {
  const { body } = renderDocument(doc, { components, views, safeHref: isLinkUrl });
  return (
    <div data-ff-preview data-ff-content aria-busy="true" className="flex flex-col">
      {body}
    </div>
  );
}
