import { storedOf } from './(app)/playground/components';
import { body } from './(app)/playground/fixture';
import { Playground } from './(app)/playground/playground';

export default function Home() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <Playground initialDoc={storedOf(body)} guest />
    </main>
  );
}
