import type { SiteBundle } from '@fancyfolio/contracts';

export function CaseStudyCards({ caseStudies }: { caseStudies: SiteBundle['caseStudies'] }) {
  if (caseStudies.length === 0) return null;
  return (
    <section aria-labelledby="case-studies" className="mx-auto max-w-3xl px-6 py-8">
      <h2 id="case-studies" className="text-2xl font-semibold tracking-tight">
        Case studies
      </h2>
      <ul className="mt-6 space-y-4">
        {caseStudies.map((study) => (
          <li key={study.slug}>
            <a
              href={`/case-studies/${encodeURIComponent(study.slug)}`}
              className="block rounded-lg border border-neutral-200 p-4 hover:border-neutral-400"
            >
              <h3 className="font-medium break-words">{study.title}</h3>
              {study.summary && <p className="mt-1 text-sm text-neutral-600">{study.summary}</p>}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
