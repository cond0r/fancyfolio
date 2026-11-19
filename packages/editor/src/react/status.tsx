import { useAtomValue } from 'jotai/react';
import { maxBlocks, maxMarks, maxText } from '../core/document.ts';
import type { Editor, Refused, SaveState, SizeCap } from '../core/types.ts';

const messages: { readonly [S in Extract<SaveState, string>]: string } = {
  idle: '',
  saving: 'Saving…',
  saved: 'Saved',
  stale: 'Not saved: a newer version exists',
  failed: 'Not saved',
};

const reasons: { readonly [R in Exclude<Refused['reason'], 'invalid' | 'size'>]: string } = {
  format: 'an unknown document format',
  shape: 'a malformed document',
};

const grouped = (count: number) => count.toLocaleString('en-US').replaceAll(',', ' ');

const caps: { readonly [C in SizeCap]: string } = {
  text: `over ${grouped(maxText)} characters`,
  blocks: `over ${grouped(maxBlocks)} blocks`,
  marks: `over ${grouped(maxMarks)} marks in a field`,
};

function why(refused: Refused): string {
  if (refused.reason === 'size') return caps[refused.cap];
  if (refused.reason === 'invalid') return `invalid block ${refused.blockIds.join(', ')}`;
  return reasons[refused.reason];
}

function refusal({ refused, readOnly }: Exclude<SaveState, string>): string {
  return `${readOnly ? 'Read only' : 'Not saved'}: ${why(refused)}`;
}

export function Status({ editor }: { readonly editor: Editor }) {
  const state = useAtomValue(editor.saveState, { store: editor.store });
  return (
    <output aria-live="polite">
      {typeof state === 'string' ? messages[state] : refusal(state)}
    </output>
  );
}
