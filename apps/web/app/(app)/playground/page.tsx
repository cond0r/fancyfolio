import type { Metadata } from 'next';
import { storedOf } from './components';
import { body } from './fixture';
import { Playground } from './playground';
import { DocumentPreview } from './preview';

export const metadata: Metadata = { title: 'Editor playground' };

const initialDoc = storedOf(body);

export default function PlaygroundPage() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <Playground initialDoc={initialDoc} preview={<DocumentPreview doc={initialDoc} />} />
    </main>
  );
}
