'use client';

import { isLinkUrl, type RoomSeed } from '@fancyfolio/contracts';
import '@fancyfolio/editor/chrome.css';
import { toStored } from '@fancyfolio/editor/document';
import type { Editor as Editing, OnSave, StoredDocument } from '@fancyfolio/editor/types';
import {
  type ChangeEvent,
  type ComponentProps,
  type ReactNode,
  Suspense,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { connectRoom } from '../../../collab/liveblocks';
import { DocumentBar } from './document-bar';
import { EditorBoundary } from './editor-boundary';
import { EditorSkeleton } from './editor-skeleton';

let loaded: Promise<typeof import('./editor')> | undefined;
let loadFailed = false;
const loadEditor = () =>
  (loaded ??= import('./editor').catch((error: unknown) => {
    loadFailed = true;
    throw error;
  }));
const forgetFailedLoad = () => {
  if (!loadFailed) return;
  loaded = undefined;
  loadFailed = false;
};

type EditorProps = ComponentProps<Awaited<ReturnType<typeof loadEditor>>['Editor']>;

function LoadedEditor(props: EditorProps) {
  const { Editor } = use(loadEditor());
  return <Editor {...props} />;
}

function Rethrow({ error }: { readonly error: unknown }): never {
  throw error;
}

type Joined = Awaited<ReturnType<typeof connectRoom>>;

const unchanging = () => () => undefined;
const roomParam = () => new URLSearchParams(window.location.search).get('room');
const sharedLink = () => roomParam() !== null;
const notShared = () => false;
const GUEST_ROOM = 'ff-playground-room';

function guestRoom() {
  if (process.env.NEXT_PUBLIC_LIVEBLOCKS_BASE_URL === undefined) return null;
  try {
    const stored = localStorage.getItem(GUEST_ROOM);
    if (stored !== null) return stored;
    const room = crypto.randomUUID();
    localStorage.setItem(GUEST_ROOM, room);
    return room;
  } catch {
    return null;
  }
}

const sharedOrGuestRoom = () => roomParam() ?? guestRoom();
const unread = () => undefined;
const uploadImage = () => Promise.resolve('/playground/sample.webp');

function seed(request: { readonly room: string; readonly seed: RoomSeed }) {
  return fetch('/api/v1/rooms/seed', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(5_000),
  });
}

function download(markdown: string) {
  const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'document.md';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

const loadRoom = () =>
  Promise.all([import('@liveblocks/client'), import('../../../collab/liveblocks'), loadEditor()]);

function useRoom(id: string | null | undefined, initialDoc: StoredDocument, onSave: OnSave) {
  const [joined, setJoined] = useState<Joined>();
  const [failed, setFailed] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);
  const rejoin = useCallback(() => {
    forgetFailedLoad();
    setFailed(undefined);
    setAttempt((count) => count + 1);
  }, []);
  useEffect(() => {
    if (id === null || id === undefined) return;
    let left = false;
    let leave = () => {};
    loadRoom()
      .then(([{ createClient }, { connectRoom }, { components }]) => {
        if (left) return undefined;
        const baseUrl = process.env.NEXT_PUBLIC_LIVEBLOCKS_BASE_URL;
        const client = createClient({
          authEndpoint: '/api/v1/rooms/auth',
          ...(baseUrl !== undefined && { baseUrl }),
        });
        const entered = client.enterRoom(`playground:${id}`, { initialPresence: {} });
        leave = entered.leave;
        return connectRoom(entered.room, initialDoc, '1', {
          now: Date.now,
          newId: () => crypto.randomUUID(),
          components,
          safeHref: isLinkUrl,
          seed,
          onSave,
        });
      })
      .then(
        (next) => {
          if (!left && next !== undefined) setJoined(next);
        },
        (error: unknown) => {
          if (!left) setFailed(error);
        },
      );
    return () => {
      left = true;
      leave();
      setJoined(undefined);
    };
  }, [id, initialDoc, onSave, attempt]);
  return { joined, failed, rejoin };
}

function useLocalDocument(initialDoc: StoredDocument) {
  const [opened, setOpened] = useState({ doc: initialDoc, key: 0 });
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
  const importMarkdown = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const [file] = event.currentTarget.files ?? [];
    if (file === undefined) return;
    Promise.all([file.text(), loadEditor()])
      .then(([markdown, { storedOf }]) => {
        latest.current = 1;
        setOpened(({ key }) => ({ doc: storedOf(markdown), key: key + 1 }));
      })
      .catch((error: unknown) => console.error(error));
  }, []);
  return { opened, saved, onSave, importMarkdown };
}

export function Playground({
  initialDoc,
  preview,
  guest = false,
}: {
  readonly initialDoc: StoredDocument;
  readonly preview: ReactNode;
  readonly guest?: boolean;
}) {
  const { opened, saved, onSave, importMarkdown } = useLocalDocument(initialDoc);
  const commits = useRef<HTMLOutputElement>(null);
  const onRender = useCallback((id: string) => commits.current?.append(`${id} `), []);
  const editor = useRef<Editing>(null);
  const exportMarkdown = useCallback(() => {
    const shown = editor.current;
    if (shown === null) return;
    loadEditor()
      .then(({ markdownOf }) => download(markdownOf(toStored(shown.doc()))))
      .catch((error: unknown) => console.error(error));
  }, []);
  const room = useSyncExternalStore(unchanging, guest ? sharedOrGuestRoom : roomParam, unread);
  const { joined, failed, rejoin } = useRoom(room, initialDoc, onSave);
  const shared = useSyncExternalStore(unchanging, sharedLink, notShared);
  const known = shared || opened.key > 0 ? null : preview;
  const placeholder = known ?? <EditorSkeleton />;
  const [ready, setReady] = useState(false);
  const attach = useCallback((shown: Editing | null) => {
    editor.current = shown;
    setReady(shown !== null);
  }, []);
  const [copied, setCopied] = useState(false);
  const onShare = () =>
    navigator.clipboard
      .writeText(`${window.location.origin}/?room=${room}`)
      .then(() => setCopied(true));
  return (
    <>
      <DocumentBar
        ready={ready}
        onExport={exportMarkdown}
        canImport={typeof room !== 'string'}
        onImport={importMarkdown}
        {...(guest && joined !== undefined && { share: { copied, onShare } })}
      />
      <div className="pl-16 md:pl-2 [&_h1]:mb-6 [&_h1]:text-4xl [&_h1]:font-semibold [&_h2]:mt-5 [&_h2]:mb-3 [&_h2]:text-2xl [&_h2]:font-semibold [&_p]:mb-3 [&_pre]:mb-3 [&_pre]:font-mono [&_blockquote]:my-3 [&_blockquote]:border-l-4 [&_blockquote]:border-neutral-300 [&_blockquote]:pl-4 [&_hr]:my-6 [&_figure]:mt-3 [&_figure_p]:mt-3 [&_img]:max-w-full [&_aside]:mt-0 [&_aside]:pt-4">
        <EditorBoundary preview={known} onRetry={rejoin}>
          <Suspense fallback={placeholder}>
            {failed !== undefined ? (
              <Rethrow error={failed} />
            ) : joined === undefined && room !== null ? (
              placeholder
            ) : (
              <LoadedEditor
                key={joined === undefined ? opened.key : 'room'}
                {...(joined ?? { initialDoc: opened.doc, version: '1', onSave })}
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
