import { hostEnv, parseEnv } from '@fancyfolio/contracts';
import { Suspense } from 'react';
import { requireOwner } from '@/lib/session.ts';

async function Overview() {
  const owner = await requireOwner('/dashboard');
  const { ROOT_DOMAIN } = parseEnv(hostEnv, process.env);
  return (
    <dl className="grid gap-2 sm:grid-cols-[max-content_1fr] sm:gap-x-6">
      <dt className="text-neutral-500">Signed in as</dt>
      <dd className="break-all">{owner.email}</dd>
      <dt className="text-neutral-500">Your site</dt>
      <dd className="break-all">{`${owner.tenant.subdomain}.${ROOT_DOMAIN}`}</dd>
    </dl>
  );
}

export default function DashboardPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <Suspense fallback={<p className="text-neutral-500">Loading your account…</p>}>
        <Overview />
      </Suspense>
    </>
  );
}
