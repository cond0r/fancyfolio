import { useAtomValue } from 'jotai/react';
import type { Editor, Refused, SaveState } from '../core/types.ts';

const messages: { readonly [S in Extract<SaveState, string>]: string } = {
  idle: '',
  saving: 'Saving…',
  saved: 'Saved',
  stale: 'Not saved: a newer version exists',
  failed: 'Not saved',
};

const reasons: { readonly [R in Exclude<Refused['reason'], 'invalid'>]: string } = {
  format: 'an unknown document format',
  shape: 'a malformed document',
  size: 'over 20 000 characters',
};

function refusal({ refused, readOnly }: Exclude<SaveState, string>): string {
  const { reason, blockIds } = refused;
  const why = reason === 'invalid' ? `invalid block ${blockIds.join(', ')}` : reasons[reason];
  return `${readOnly ? 'Read only' : 'Not saved'}: ${why}`;
}

export function Status({ editor }: { readonly editor: Editor }) {
  const state = useAtomValue(editor.saveState, { store: editor.store });
  return (
    <output aria-live="polite">
      {typeof state === 'string' ? messages[state] : refusal(state)}
    </output>
  );
}
