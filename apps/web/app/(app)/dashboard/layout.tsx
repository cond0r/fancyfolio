import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { SignOutButton } from './sign-out-button.tsx';

export const metadata: Metadata = { title: 'Dashboard', robots: { index: false } };

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-6 px-4 py-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <Link href="/dashboard" className="font-semibold">
          Fancyfolio
        </Link>
        <nav aria-label="Dashboard" className="flex items-center gap-4">
          <Link href="/dashboard/profile" className="text-sm hover:underline">
            Profile
          </Link>
          <Link href="/dashboard/experiences" className="text-sm hover:underline">
            Experience
          </Link>
          <Link href="/dashboard/projects" className="text-sm hover:underline">
            Projects
          </Link>
          <SignOutButton />
        </nav>
      </header>
      <main className="flex flex-col gap-6">{children}</main>
    </div>
  );
}
