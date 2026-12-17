import Link from 'next/link';

export default function CaseStudyNotFound() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight">This case study does not exist</h1>
      <Link href="/" className="mt-4 inline-block text-sm text-neutral-500 hover:underline">
        ← Back to the portfolio
      </Link>
    </main>
  );
}
