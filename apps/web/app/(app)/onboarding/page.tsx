import { hostEnv, parseEnv } from '@fancyfolio/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { requireMe } from '@/lib/session.ts';
import { OnboardingForm } from './form.tsx';

export const metadata: Metadata = { title: 'Choose your subdomain', robots: { index: false } };

async function Gate() {
  const me = await requireMe('/onboarding');
  if (me.tenant !== null) redirect('/dashboard');
  const { ROOT_DOMAIN } = parseEnv(hostEnv, process.env);
  return <OnboardingForm suffix={`.${ROOT_DOMAIN}`} />;
}

export default function OnboardingPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 px-4">
      <h1 className="text-2xl font-semibold">Choose your subdomain</h1>
      <Suspense fallback={<p className="text-neutral-500">Loading…</p>}>
        <Gate />
      </Suspense>
    </main>
  );
}
