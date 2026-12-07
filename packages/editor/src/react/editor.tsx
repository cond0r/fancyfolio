'use client';

import { useAtomValue } from 'jotai/react';
import {
  type ComponentType,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
} from 'react';
import { registryOf } from '../core/registry.ts';
import { createEditor } from '../core/store.ts';
import type {
  AnyComponent,
  Editor,
  ImportAdapter,
  OnSave,
  Presence,
  Saving,
  Version,
} from '../core/types.ts';
import { bindSelection } from '../dom/chrome.ts';
import { bindEditor } from '../dom/field.ts';
import { bindImages } from '../dom/image.ts';
import { bindPresence } from '../dom/presence.ts';
import { Block, Placeholder } from './block.tsx';
import { Chrome } from './chrome.tsx';
import { Slash } from './slash.tsx';
import { Status } from './status.tsx';
import { Toolbar } from './toolbar.tsx';
import type {
  AnyViews,
  EditorProps,
  Insert,
  Insertion,
  ReactEditorOptions,
  SurfaceProps,
  ViewMap,
} from './types.ts';
import { shipped } from './views.tsx';

export { Code, Divider, Image, ListItem, Quote } from './views.tsx';

const texts: Insert<readonly []> = [
  { type: 'paragraph', props: {}, label: 'Text' },
  { type: 'heading', props: { level: 1 }, label: 'Heading 1' },
  { type: 'heading', props: { level: 2 }, label: 'Heading 2' },
  { type: 'heading', props: { level: 3 }, label: 'Heading 3' },
];

function Surface({
  editor,
  handle,
  views,
  components,
  insert,
  onRender,
  renderBlockChrome,
  uploadImage,
}: SurfaceProps) {
  const ids = useAtomValue(editor.ids, { store: editor.store });
  useImperativeHandle(handle, () => editor, [editor]);
  const peers = useCallback((layer: HTMLDivElement) => bindPresence(layer, editor), [editor]);
  const bind = useCallback(
    (root: HTMLDivElement) => {
      const unbind = [bindEditor(root, editor), bindSelection(root, editor)];
      if (uploadImage !== undefined) unbind.push(bindImages(root, editor, uploadImage));
      return () => {
        for (const run of unbind) run();
      };
    },
    [editor, uploadImage],
  );
  const offered = useMemo(
    () => (uploadImage === undefined ? insert.filter(({ type }) => type !== 'image') : insert),
    [insert, uploadImage],
  );
  return (
    <div ref={bind} data-ff-editor="" tabIndex={-1}>
      {ids.map((id) => (
        <Block
          key={id}
          id={id}
          editor={editor}
          views={views}
          components={components}
          onRender={onRender}
        />
      ))}
      {ids.length === 0 && <Placeholder />}
      <Chrome editor={editor} components={components} insert={offered} render={renderBlockChrome} />
      <div ref={peers} data-ff-presence="" aria-hidden="true" />
      <Status editor={editor} />
      <span data-ff-live="" aria-live="polite" />
      <Slash editor={editor} insert={offered} />
      <Toolbar editor={editor} />
    </div>
  );
}

function savingOf(version: Version | undefined, onSave: OnSave | undefined): Saving {
  return version === undefined || onSave === undefined ? {} : { version, onSave };
}

function own(editor: Editor): Omit<Presence, 'userId'> | null {
  const selection = editor.store.get(editor.selection);
  if (selection.kind !== 'text') return null;
  const { blockId, field, from, to } = selection;
  return { blockId, field, from, to };
}

export function createReactEditor<const P extends readonly AnyComponent[]>(
  options: ReactEditorOptions<P>,
): ComponentType<EditorProps>;
export function createReactEditor({
  components,
  views,
  insert = texts,
  imports,
}: {
  readonly components: readonly AnyComponent[];
  readonly views: AnyViews;
  readonly insert?: readonly Insertion[];
  readonly imports?: readonly ImportAdapter[];
}): ComponentType<EditorProps> {
  const all: ViewMap = new Map(Object.entries({ ...shipped, ...views }));
  const registered = registryOf(components).components;
  const base = { now: Date.now, newId: () => crypto.randomUUID(), components, imports };
  return function ReactEditor({
    ref,
    initialDoc,
    collab,
    onRender,
    renderBlockChrome,
    safeHref,
    uploadImage,
    version,
    onSave,
  }: EditorProps) {
    const [plain] = useState(() =>
      initialDoc === undefined
        ? undefined
        : createEditor(initialDoc, { ...base, safeHref, ...savingOf(version, onSave) }),
    );
    const [joined, setJoined] = useState<Editor>();
    useEffect(() => {
      if (collab === undefined) return;
      const editor = createEditor(undefined, {
        ...base,
        collab,
        safeHref,
        ...savingOf(version, onSave),
      });
      setJoined(editor);
      const presenting = collab.onPresence?.((others) => editor.setPresence(others));
      const publish = () => presenting?.publish(own(editor));
      const unsubscribe = editor.store.sub(editor.selection, publish);
      publish();
      return () => {
        unsubscribe();
        presenting?.stop();
        editor.disconnect();
      };
    }, [collab, safeHref, version, onSave]);
    const editor = plain ?? joined;
    return editor === undefined ? null : (
      <Surface
        editor={editor}
        handle={ref}
        views={all}
        components={registered}
        insert={insert}
        onRender={onRender}
        renderBlockChrome={renderBlockChrome}
        uploadImage={uploadImage}
      />
    );
  };
}
