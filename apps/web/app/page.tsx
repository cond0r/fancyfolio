import { storedOf } from './(app)/playground/components';
import { body } from './(app)/playground/fixture';
import { Playground } from './(app)/playground/playground';
import { DocumentPreview } from './(app)/playground/preview';

const initialDoc = storedOf(body);

export default function Home() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <Playground initialDoc={initialDoc} preview={<DocumentPreview doc={initialDoc} />} guest />
    </main>
  );
}
