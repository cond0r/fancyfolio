import type { SiteBundle } from '@fancyfolio/contracts';
import { LinkView } from '@/components/blocks/link.tsx';

export function ProjectList({ projects }: { projects: SiteBundle['projects'] }) {
  if (projects.length === 0) return null;
  return (
    <section aria-labelledby="projects" className="mx-auto max-w-3xl px-6 py-8">
      <h2 id="projects" className="text-2xl font-semibold tracking-tight">
        Projects
      </h2>
      <ul className="mt-6 grid gap-6 sm:grid-cols-2">
        {projects.map((project) => (
          <li key={project.id} className="rounded-lg border border-neutral-200 p-4">
            <h3 className="font-medium break-words">{project.name}</h3>
            {project.description && (
              <p className="mt-1 text-sm text-neutral-600 break-words">{project.description}</p>
            )}
            {project.tags.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-2 text-xs text-neutral-600">
                {project.tags.map((tag) => (
                  <li key={tag} className="rounded bg-neutral-100 px-2 py-0.5">
                    {tag}
                  </li>
                ))}
              </ul>
            )}
            {(project.url || project.repoUrl) && (
              <p className="mt-3 flex gap-4 text-sm">
                {project.url && <LinkView href={project.url}>Website</LinkView>}
                {project.repoUrl && <LinkView href={project.repoUrl}>Source</LinkView>}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
