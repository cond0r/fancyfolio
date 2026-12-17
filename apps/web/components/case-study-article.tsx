import { type CaseStudy, isLinkUrl } from '@fancyfolio/contracts';
import '@fancyfolio/editor/content.css';
import { portfolio } from '@fancyfolio/editor/portfolio';
import { renderDocument } from '@fancyfolio/editor/render';
import { publishedViews } from './blocks/views.ts';

const components = portfolio({ safeSrc: () => false });

export function CaseStudyArticle({
  study,
  tenantId,
}: {
  readonly study: Pick<CaseStudy, 'slug' | 'title' | 'summary' | 'body'>;
  readonly tenantId: string;
}) {
  const { body, refused } = renderDocument(study.body, {
    components,
    views: publishedViews,
    safeHref: isLinkUrl,
  });
  if (refused !== undefined) {
    const { reason, blockIds } = refused;
    console.error(
      JSON.stringify({ event: 'document-refused', reason, blockIds, tenantId, slug: study.slug }),
    );
  }
  return (
    <article className="mt-8">
      <h1 className="text-4xl font-semibold tracking-tight break-words">{study.title}</h1>
      {study.summary && <p className="mt-4 text-lg text-neutral-600">{study.summary}</p>}
      <div
        data-ff-content
        className="mt-8 space-y-4 leading-7 break-words [&_a]:underline [&_h2]:text-2xl [&_h2]:font-semibold [&_h3]:text-xl [&_h3]:font-semibold [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-neutral-100 [&_pre]:p-4 [&_pre]:text-sm"
      >
        {body}
      </div>
    </article>
  );
}
