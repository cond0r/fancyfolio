'use client';

import { isLinkUrl, type RoomSeed } from '@fancyfolio/contracts';
import '@fancyfolio/editor/chrome.css';
import { toStored } from '@fancyfolio/editor/document';
import type { Editor as Editing, OnSave, StoredDocument } from '@fancyfolio/editor/types';
import dynamic from 'next/dynamic';
import {
  type ChangeEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { connectRoom } from '../../../collab/liveblocks';
import { views } from '../../../components/blocks/views';

let loaded: Promise<typeof import('./components')> | undefined;
const loadComponents = () => (loaded ??= import('./components'));

const Editor = dynamic(
  () =>
    Promise.all([import('@fancyfolio/editor/react'), loadComponents()]).then(
      ([{ createReactEditor }, { components, imports }]) =>
        createReactEditor({
          components,
          views,
          imports,
          insert: [
            { type: 'paragraph', props: {}, label: 'Text' },
            { type: 'heading', props: { level: 1 }, label: 'Heading 1' },
            { type: 'heading', props: { level: 2 }, label: 'Heading 2' },
            { type: 'heading', props: { level: 3 }, label: 'Heading 3' },
            {
              type: 'listItem',
              props: { ordered: false, depth: 0 },
              label: 'Bulleted list',
              iconPath: 'M6.5 4.5h7M6.5 8h7M6.5 11.5h7M3 4.5h.01M3 8h.01M3 11.5h.01',
            },
            {
              type: 'listItem',
              props: { ordered: true, depth: 0 },
              label: 'Numbered list',
              iconPath: 'M6.5 4.5h7M6.5 8h7M6.5 11.5h7M2.5 3.5 3.5 3v3M2.5 10h1.5l-1.5 2h1.5',
            },
            {
              type: 'quote',
              props: {},
              label: 'Quote',
              iconPath: 'M3.5 3.5v9M6.5 5.5h6M6.5 8h6M6.5 10.5h4',
            },
            {
              type: 'code',
              props: {},
              label: 'Code',
              iconPath: 'M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5',
            },
            { type: 'divider', props: {}, label: 'Divider', iconPath: 'M2.5 8h11' },
            {
              type: 'metric',
              props: {},
              label: 'Metric',
              iconPath: 'M3.5 12.5v-3M8 12.5v-9M12.5 12.5v-6',
            },
            {
              type: 'callout',
              props: { tone: 'info' },
              label: 'Callout',
              iconPath: 'M3.5 3.5h9v7h-5l-3 2.5v-2.5h-1zM8 6v1.5',
            },
            {
              type: 'image',
              props: { src: '' },
              label: 'Image',
              iconPath: 'M2.5 3.5h11v9h-11zM2.5 10.5l3-3 3 3 2-2 3 3M10.5 6h.01',
            },
          ],
        }),
    ),
  { ssr: false },
);

type Joined = Awaited<ReturnType<typeof connectRoom>>;

const unchanging = () => () => undefined;
const roomParam = () => new URLSearchParams(window.location.search).get('room');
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

function useRoom(id: string | null | undefined, initialDoc: StoredDocument, onSave: OnSave) {
  const [joined, setJoined] = useState<Joined>();
  useEffect(() => {
    if (id === null || id === undefined) return;
    let left = false;
    let leave = () => {};
    Promise.all([
      import('@liveblocks/client'),
      import('../../../collab/liveblocks'),
      loadComponents(),
    ])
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
          if (!left) console.error(error);
        },
      );
    return () => {
      left = true;
      leave();
      setJoined(undefined);
    };
  }, [id, initialDoc, onSave]);
  return joined;
}

export function Playground({
  initialDoc,
  guest = false,
}: {
  readonly initialDoc: StoredDocument;
  readonly guest?: boolean;
}) {
  const [opened, setOpened] = useState({ doc: initialDoc, key: 0 });
  const commits = useRef<HTMLOutputElement>(null);
  const onRender = useCallback((id: string) => commits.current?.append(`${id} `), []);
  const saved = useRef<HTMLOutputElement>(null);
  const editor = useRef<Editing>(null);
  const latest = useRef(1);
  const onSave = useCallback<OnSave>(async (doc, version) => {
    if (version !== String(latest.current)) return { ok: false, reason: 'stale' };
    latest.current += 1;
    const { markdownOf } = await loadComponents();
    if (saved.current !== null) {
      saved.current.textContent = markdownOf(doc);
      saved.current.dataset.blocks = String(doc.blocks.length);
    }
    return { ok: true, version: String(latest.current) };
  }, []);
  const exportMarkdown = useCallback(() => {
    const shown = editor.current;
    if (shown === null) return;
    loadComponents()
      .then(({ markdownOf }) => download(markdownOf(toStored(shown.doc()))))
      .catch((error: unknown) => console.error(error));
  }, []);
  const importMarkdown = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const [file] = event.currentTarget.files ?? [];
    if (file === undefined) return;
    Promise.all([file.text(), loadComponents()])
      .then(([markdown, { storedOf }]) => {
        latest.current = 1;
        setOpened(({ key }) => ({ doc: storedOf(markdown), key: key + 1 }));
      })
      .catch((error: unknown) => console.error(error));
  }, []);
  const room = useSyncExternalStore(unchanging, guest ? sharedOrGuestRoom : roomParam, unread);
  const joined = useRoom(room, initialDoc, onSave);
  const [copied, setCopied] = useState(false);
  const share = () =>
    navigator.clipboard
      .writeText(`${window.location.origin}/?room=${room}`)
      .then(() => setCopied(true));
  return (
    <>
      {guest && joined !== undefined && (
        <button
          type="button"
          onClick={share}
          className="mb-6 rounded border border-neutral-300 px-3 py-1 text-sm hover:bg-neutral-100"
        >
          {copied ? 'Link copied' : 'Copy share link'}
        </button>
      )}
      <div className="pl-16 md:pl-2 [&_h1]:mb-6 [&_h1]:text-4xl [&_h1]:font-semibold [&_h2]:mt-5 [&_h2]:mb-3 [&_h2]:text-2xl [&_h2]:font-semibold [&_p]:mb-3 [&_pre]:mb-3 [&_pre]:font-mono [&_blockquote]:my-3 [&_blockquote]:border-l-4 [&_blockquote]:border-neutral-300 [&_blockquote]:pl-4 [&_hr]:my-6 [&_figure]:mt-3 [&_figure_p]:mt-3 [&_img]:max-w-full [&_aside]:mt-0 [&_aside]:pt-4">
        {room === null && (
          <Editor
            key={opened.key}
            ref={editor}
            initialDoc={opened.doc}
            version="1"
            onSave={onSave}
            onRender={onRender}
            safeHref={isLinkUrl}
            uploadImage={uploadImage}
          />
        )}
        {joined !== undefined && (
          <Editor
            {...joined}
            ref={editor}
            onRender={onRender}
            safeHref={isLinkUrl}
            uploadImage={uploadImage}
          />
        )}
      </div>
      <button type="button" onClick={exportMarkdown}>
        Export .md
      </button>
      {room === null && (
        <label>
          Import .md
          <input type="file" accept=".md,text/markdown" onChange={importMarkdown} />
        </label>
      )}
      <output ref={commits} hidden data-testid="commits" />
      <output ref={saved} hidden data-testid="saved" />
    </>
  );
}
