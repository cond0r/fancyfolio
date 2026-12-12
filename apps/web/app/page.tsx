import { storedOf } from './_home/components';
import { body } from './_home/fixture';
import { HomeEditor } from './_home/home-editor';
import { DocumentPreview } from './_home/preview';

const initialDoc = storedOf(body);

export default function Home() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <HomeEditor initialDoc={initialDoc} preview={<DocumentPreview doc={initialDoc} />} />
    </main>
  );
}
