import { projectList } from '@fancyfolio/contracts';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { readOwned } from '@/lib/dashboard.ts';
import { requireOwner } from '@/lib/session.ts';
import { NewProjectForm, ProjectItem } from './form.tsx';

export const metadata: Metadata = { title: 'Projects' };

async function Projects() {
  await requireOwner('/dashboard/projects');
  const items = await readOwned('/api/v1/me/projects', projectList);
  await connection();
  const idempotencyKey = crypto.randomUUID();
  return (
    <>
      <section aria-labelledby="new-project" className="flex flex-col gap-4">
        <h2 id="new-project" className="text-lg font-semibold">
          Add a project
        </h2>
        <NewProjectForm idempotencyKey={idempotencyKey} />
      </section>
      <section aria-labelledby="your-projects" className="flex flex-col gap-4">
        <h2 id="your-projects" className="text-lg font-semibold">
          Your projects
        </h2>
        {items.length === 0 ? (
          <p className="text-neutral-500">Nothing yet.</p>
        ) : (
          <ul className="flex flex-col gap-6">
            {items.map((item) => (
              <li key={`${item.id}:${item.updatedAt}`}>
                <ProjectItem item={item} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export default function ProjectsPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Projects</h1>
      <Suspense fallback={<p className="text-neutral-500">Loading your projects…</p>}>
        <Projects />
      </Suspense>
    </>
  );
}
