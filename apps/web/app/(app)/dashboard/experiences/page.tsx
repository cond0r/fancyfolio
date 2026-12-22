import { experienceList } from '@fancyfolio/contracts';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { readOwned } from '@/lib/dashboard.ts';
import { requireOwner } from '@/lib/session.ts';
import { ExperienceItem, NewExperienceForm } from './form.tsx';

export const metadata: Metadata = { title: 'Experience' };

async function Experiences() {
  await requireOwner('/dashboard/experiences');
  const items = await readOwned('/api/v1/me/experiences', experienceList);
  await connection();
  const idempotencyKey = crypto.randomUUID();
  return (
    <>
      <section aria-labelledby="new-experience" className="flex flex-col gap-4">
        <h2 id="new-experience" className="text-lg font-semibold">
          Add an experience
        </h2>
        <NewExperienceForm idempotencyKey={idempotencyKey} />
      </section>
      <section aria-labelledby="your-experience" className="flex flex-col gap-4">
        <h2 id="your-experience" className="text-lg font-semibold">
          Your experience
        </h2>
        {items.length === 0 ? (
          <p className="text-neutral-500">Nothing yet.</p>
        ) : (
          <ul className="flex flex-col gap-6">
            {items.map((item) => (
              <li key={`${item.id}:${item.updatedAt}`}>
                <ExperienceItem item={item} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export default function ExperiencesPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Experience</h1>
      <Suspense fallback={<p className="text-neutral-500">Loading your experience…</p>}>
        <Experiences />
      </Suspense>
    </>
  );
}
