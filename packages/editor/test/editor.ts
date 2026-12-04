import { toStored } from '../src/core/document.ts';
import { registryOf } from '../src/core/registry.ts';
import { createEditor } from '../src/core/store.ts';
import type { Doc, Editor, EditorOptions, SaveResult } from '../src/core/types.ts';
import { fromMarkdown, toMarkdown } from '../src/markdown/markdown.ts';
import type { AnyCodecs } from '../src/markdown/types.ts';

const exports = new WeakMap<Editor, () => SaveResult>();

export function editorOf(
  source: string | Doc,
  { codecs, ...options }: EditorOptions & { readonly codecs?: AnyCodecs },
): Editor {
  const registry = registryOf(options.components ?? [], options.safeHref);
  const loaded =
    typeof source === 'string'
      ? fromMarkdown(source, { registry, codecs, newId: options.newId })
      : source;
  const editor = createEditor(loaded.ids.length === 0 ? undefined : toStored(loaded), options);
  const { sources } = loaded;
  exports.set(editor, () => toMarkdown({ ...editor.doc(), sources }, { registry, codecs }));
  return editor;
}

export function markdownOf(editor: Editor): SaveResult {
  const exported = exports.get(editor);
  if (exported === undefined) throw new Error('the editor was not made by editorOf');
  return exported();
}
