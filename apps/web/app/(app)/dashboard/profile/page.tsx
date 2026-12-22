import { LIMITS, profileResponse } from '@fancyfolio/contracts';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { readOwned } from '@/lib/dashboard.ts';
import { requireOwner } from '@/lib/session.ts';
import { ProfileForm } from './form.tsx';

export const metadata: Metadata = { title: 'Profile' };

async function ProfileEditor() {
  await requireOwner('/dashboard/profile');
  const { displayName, headline, location, bioMd, links, updatedAt } = await readOwned(
    '/api/v1/me/profile',
    profileResponse,
  );
  return (
    <ProfileForm
      key={updatedAt}
      profile={{ displayName, headline, location, bioMd, links, updatedAt }}
      maxLinks={LIMITS.links}
    />
  );
}

export default function ProfilePage() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Profile</h1>
      <Suspense fallback={<p className="text-neutral-500">Loading your profile…</p>}>
        <ProfileEditor />
      </Suspense>
    </>
  );
}
