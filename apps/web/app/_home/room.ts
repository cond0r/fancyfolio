'use client';

import { isLinkUrl, type RoomSeed } from '@fancyfolio/contracts';
import type { OnSave, StoredDocument } from '@fancyfolio/editor/types';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { connectRoom } from '../../collab/liveblocks';
import { forgetFailedLoad, loadEditor } from './load-editor';

type Joined = Awaited<ReturnType<typeof connectRoom>>;
type Sharing = {
  readonly doc: StoredDocument;
  readonly done: (link: string) => void;
  readonly fail: (error: unknown) => void;
};

const ROOM_KEY = 'ff-playground-room';
const baseUrl = process.env.NEXT_PUBLIC_LIVEBLOCKS_BASE_URL;
export const canShare = baseUrl !== undefined;

function storedRoom() {
  if (!canShare) return null;
  try {
    return localStorage.getItem(ROOM_KEY);
  } catch {
    return null;
  }
}

const loaded: { room?: string | null } = {};

function loadedRoom() {
  if (loaded.room === undefined) {
    loaded.room = new URLSearchParams(window.location.search).get('room') ?? storedRoom();
  }
  return loaded.room;
}

const unchanging = () => () => {};
const unread = () => undefined;

function remember(room: string) {
  loaded.room = room;
  try {
    localStorage.setItem(ROOM_KEY, room);
  } catch {}
}

export const linkOf = (room: string) => `${window.location.origin}/?room=${room}`;

function seed(request: { readonly room: string; readonly seed: RoomSeed }) {
  return fetch('/api/v1/rooms/seed', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(5_000),
  });
}

const loadRoom = () =>
  Promise.all([import('@liveblocks/client'), import('../../collab/liveblocks'), loadEditor()]);

export function useRoom(initialDoc: StoredDocument, onSave: OnSave) {
  const [shared, setShared] = useState<{ readonly id: string; readonly sharing: Sharing }>();
  const [joined, setJoined] = useState<Joined>();
  const [failed, setFailed] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);
  const opened = useSyncExternalStore(unchanging, loadedRoom, unread);
  const room = shared?.id ?? opened;
  const sharing = shared?.sharing;
  const rejoin = useCallback(() => {
    forgetFailedLoad();
    setFailed(undefined);
    setAttempt((count) => count + 1);
  }, []);
  const share = useCallback(
    (doc: StoredDocument) =>
      new Promise<string>((done, fail) =>
        setShared({ id: crypto.randomUUID(), sharing: { doc, done, fail } }),
      ),
    [],
  );
  useEffect(() => {
    if (room === null || room === undefined) return;
    let left = false;
    let leave = () => {};
    loadRoom()
      .then(([{ createClient }, { connectRoom }, { components }]) => {
        if (left) return undefined;
        const client = createClient({
          authEndpoint: '/api/v1/rooms/auth',
          ...(baseUrl !== undefined && { baseUrl }),
        });
        const entered = client.enterRoom(`playground:${room}`, { initialPresence: {} });
        leave = entered.leave;
        return connectRoom(entered.room, sharing?.doc ?? initialDoc, '1', {
          now: Date.now,
          newId: () => crypto.randomUUID(),
          components,
          safeHref: isLinkUrl,
          seed,
          onSave,
        });
      })
      .then((next) => {
        if (left || next === undefined) return;
        if (sharing !== undefined) {
          remember(room);
          sharing.done(linkOf(room));
        }
        setJoined(next);
      })
      .catch((error: unknown) => {
        if (left) return;
        if (sharing === undefined) {
          setFailed(error);
          return;
        }
        setShared(undefined);
        sharing.fail(error);
      });
    return () => {
      left = true;
      leave();
      setJoined(undefined);
    };
  }, [room, sharing, initialDoc, onSave, attempt]);
  const joining = shared !== undefined && joined === undefined;
  return { room, joined, joining, failed, rejoin, share };
}
