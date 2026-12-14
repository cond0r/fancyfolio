'use client';

import { isLinkUrl } from '@fancyfolio/contracts';
import '@fancyfolio/editor/chrome.css';
import { toStored } from '@fancyfolio/editor/document';
import type { Editor as Editing, OnSave, StoredDocument } from '@fancyfolio/editor/types';
import {
  type ChangeEvent,
  type ComponentProps,
  type ReactNode,
  type RefObject,
  Suspense,
  use,
  useCallback,
  useRef,
  useState,
} from 'react';
import { DocumentBar } from './document-bar';
import { EditorBoundary } from './editor-boundary';
import { EditorSkeleton } from './editor-skeleton';
import { loadEditor } from './load-editor';
import { canShare, linkOf, useRoom } from './room';

type EditorProps = ComponentProps<Awaited<ReturnType<typeof loadEditor>>['Editor']>;

function LoadedEditor(props: EditorProps) {
  const { Editor } = use(loadEditor());
  return <Editor {...props} />;
}

function Rethrow({ error }: { readonly error: unknown }): never {
  throw error;
}

const uploadImage = () => Promise.resolve('/playground/sample.webp');

function download(markdown: string) {
  const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'document.md';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function useLocalDocument() {
  const saved = useRef<HTMLOutputElement>(null);
  const latest = useRef(1);
  const onSave = useCallback<OnSave>(async (doc, version) => {
    if (version !== String(latest.current)) return { ok: false, reason: 'stale' };
    latest.current += 1;
    const { markdownOf } = await loadEditor();
    if (saved.current !== null) {
      saved.current.textContent = markdownOf(doc);
      saved.current.dataset.blocks = String(doc.blocks.length);
    }
    return { ok: true, version: String(latest.current) };
  }, []);
  const restart = useCallback(() => {
    latest.current = 1;
  }, []);
  return { saved, onSave, restart };
}

function useImport(editor: RefObject<Editing | null>) {
  const [importFailed, setImportFailed] = useState(false);
  const importMarkdown = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const input = event.currentTarget;
      const [file] = input.files ?? [];
      if (file === undefined) return;
      file
        .text()
        .then((markdown) => setImportFailed(!(editor.current?.paste(markdown, 'file') ?? false)))
        .catch((error: unknown) => {
          setImportFailed(true);
          console.error(error);
        })
        .finally(() => {
          input.value = '';
        });
    },
    [editor],
  );
  return { importFailed, importMarkdown };
}

function useShareLink(
  room: string | null | undefined,
  share: (doc: StoredDocument) => Promise<string>,
  restart: () => void,
  editor: RefObject<Editing | null>,
) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const onShare = () => {
    const shown = editor.current;
    if (shown === null) return;
    setFailed(false);
    let link: Promise<string>;
    if (typeof room === 'string') link = Promise.resolve(linkOf(room));
    else {
      link = share(toStored(shown.doc())).then((url) => {
        restart();
        return url;
      });
    }
    const text = link.then((url) => new Blob([url], { type: 'text/plain' }));
    Promise.all([text, navigator.clipboard.write([new ClipboardItem({ 'text/plain': text })])])
      .then(() => setCopied(true))
      .catch((error: unknown) => {
        setFailed(true);
        console.error(error);
      });
  };
  return { copied, failed, onShare };
}

export function HomeEditor({
  initialDoc,
  preview,
}: {
  readonly initialDoc: StoredDocument;
  readonly preview: ReactNode;
}) {
  const { saved, onSave, restart } = useLocalDocument();
  const commits = useRef<HTMLOutputElement>(null);
  const onRender = useCallback((id: string) => commits.current?.append(`${id} `), []);
  const editor = useRef<Editing>(null);
  const { importFailed, importMarkdown } = useImport(editor);
  const exportMarkdown = useCallback(() => {
    const shown = editor.current;
    if (shown === null) return;
    loadEditor()
      .then(({ markdownOf }) => download(markdownOf(toStored(shown.doc()))))
      .catch((error: unknown) => console.error(error));
  }, []);
  const { room, joined, joining, failed, rejoin, share } = useRoom(initialDoc, onSave);
  const known = typeof room === 'string' ? null : preview;
  const placeholder = known ?? <EditorSkeleton />;
  const [ready, setReady] = useState(false);
  const attach = useCallback((shown: Editing | null) => {
    editor.current = shown;
    setReady(shown !== null);
  }, []);
  const { copied, failed: shareFailed, onShare } = useShareLink(room, share, restart, editor);
  return (
    <>
      <DocumentBar
        ready={ready}
        onExport={exportMarkdown}
        canImport={ready && typeof room !== 'string'}
        onImport={importMarkdown}
        importFailed={importFailed}
        {...(canShare && { share: { copied, failed: shareFailed, joining, onShare } })}
      />
      <div
        inert={joining}
        aria-busy={joining}
        className="pl-16 md:pl-2 [&_h1]:mb-6 [&_h1]:text-4xl [&_h1]:font-semibold [&_h2]:mt-5 [&_h2]:mb-3 [&_h2]:text-2xl [&_h2]:font-semibold [&_p]:mb-3 [&_pre]:mb-3 [&_pre]:font-mono [&_blockquote]:my-3 [&_blockquote]:border-l-4 [&_blockquote]:border-neutral-300 [&_blockquote]:pl-4 [&_hr]:my-6 [&_figure]:mt-3 [&_figure_p]:mt-3 [&_img]:max-w-full [&_aside]:mt-0 [&_aside]:pt-4"
      >
        <EditorBoundary preview={known} onRetry={rejoin}>
          <Suspense fallback={placeholder}>
            {failed !== undefined ? (
              <Rethrow error={failed} />
            ) : joined === undefined && room !== null && !joining ? (
              placeholder
            ) : (
              <LoadedEditor
                key={joined === undefined ? 'local' : 'room'}
                {...(joined ?? { initialDoc, version: '1', onSave })}
                ref={attach}
                onRender={onRender}
                safeHref={isLinkUrl}
                uploadImage={uploadImage}
              />
            )}
          </Suspense>
        </EditorBoundary>
      </div>
      <output ref={commits} hidden data-testid="commits" />
      <output ref={saved} hidden data-testid="saved" />
    </>
  );
}
