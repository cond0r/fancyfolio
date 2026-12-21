import Link from 'next/link';
import { storedOf } from './_home/components';
import { body } from './_home/fixture';
import { HomeEditor } from './_home/home-editor';
import { DocumentPreview } from './_home/preview';

const initialDoc = storedOf(body);

export default function Home() {
  return (
    <main className="relative mx-auto max-w-2xl px-6 py-16">
      <nav aria-label="Account" className="absolute top-5 right-6">
        <Link href="/sign-in" className="text-sm underline">
          Sign in
        </Link>
      </nav>
      <HomeEditor initialDoc={initialDoc} preview={<DocumentPreview doc={initialDoc} />} />
    </main>
  );
}
