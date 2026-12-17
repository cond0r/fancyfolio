import type { SiteBundle } from '@fancyfolio/contracts';
import { MarkdownBody } from '../../lib/markdown.tsx';

type Experience = SiteBundle['experiences'][number];

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function monthOf(date: string): string {
  return `${months[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;
}

function period(item: Experience): string {
  const end = item.endsOn === null ? 'Present' : monthOf(item.endsOn);
  return [`${monthOf(item.startsOn)} – ${end}`, item.location].filter(Boolean).join(' · ');
}

function currentFirst(a: Experience, b: Experience): number {
  return Number(a.endsOn !== null) - Number(b.endsOn !== null);
}

export function Timeline({ experiences }: { experiences: Experience[] }) {
  if (experiences.length === 0) return null;
  return (
    <section aria-labelledby="experience" className="mx-auto max-w-3xl px-6 py-8">
      <h2 id="experience" className="text-2xl font-semibold tracking-tight">
        Experience
      </h2>
      <ol className="mt-6 space-y-8 border-l border-neutral-200 pl-6">
        {experiences.toSorted(currentFirst).map((item) => (
          <li key={item.id}>
            <h3 className="text-lg font-medium break-words">{`${item.role} · ${item.company}`}</h3>
            <p className="text-sm text-neutral-500">{period(item)}</p>
            {item.summaryMd && (
              <div className="mt-2">
                <MarkdownBody source={item.summaryMd} />
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
