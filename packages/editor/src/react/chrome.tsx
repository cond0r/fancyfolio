import { type MouseEvent, memo, useCallback, useId, useMemo, useRef, useState } from 'react';
import type { Block, BlockId, Editor } from '../core/types.ts';
import { bindChrome, choose } from '../dom/chrome.ts';
import { bindDrag } from '../dom/drag.ts';
import { bindOverlay } from '../dom/overlay.ts';
import { entriesOf, sameKind } from './entries.ts';
import { iconPaths } from './icon-paths.ts';
import { Icon } from './icons.tsx';
import { Settings } from './settings.tsx';
import type { ChromeProps, Entry, Insertion } from './types.ts';

const entries = new WeakMap<Element, Entry>();

const dots = (xs: readonly number[], ys: readonly number[]) => (
  <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="currentColor">
    {ys.flatMap((y) => xs.map((x) => <circle key={`${x} ${y}`} cx={x} cy={y} r="1.5" />))}
  </svg>
);

const labelsOf = (insert: readonly Insertion[]) => (block: Block) =>
  (insert.find((item) => sameKind(item, block)) ?? insert.find((item) => item.type === block.type))
    ?.label ?? block.type;

function refresh(editor: Editor, menu: HTMLElement, blockId: BlockId) {
  const block = editor.view.blocks.get(blockId);
  for (const item of menu.querySelectorAll<HTMLElement>('[role^="menuitem"]')) {
    const gate = entries.get(item);
    if (gate === undefined) continue;
    item.setAttribute('aria-disabled', String(!gate.can(blockId)));
    if (gate.kind !== undefined) {
      const checked = block !== undefined && sameKind(gate.kind, block);
      item.setAttribute('aria-checked', String(checked));
    }
  }
}

const Item = memo(function Item({ entry }: { readonly entry: Entry }) {
  const bind = useCallback(
    (item: HTMLButtonElement) => {
      entries.set(item, entry);
      return () => {
        entries.delete(item);
      };
    },
    [entry],
  );
  const onClick = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => choose(event.currentTarget, entry.run),
    [entry],
  );
  const role =
    entry.kind === undefined
      ? { role: 'menuitem' }
      : { role: 'menuitemradio', 'aria-checked': false as const };
  return (
    <button
      ref={bind}
      type="button"
      {...role}
      tabIndex={-1}
      onClick={onClick}
      data-ff-danger={entry.danger}
      data-ff-hint={entry.hint}
    >
      <Icon path={entry.iconPath} />
      {entry.label}
    </button>
  );
});

export const Chrome = memo(function Chrome({ editor, components, insert, render }: ChromeProps) {
  const element = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [menu, inserting] = [useId(), useId()];
  const [configured, setConfigured] = useState<BlockId>();
  const { kinds, actions, inserts } = useMemo(
    () =>
      entriesOf(editor, insert, components, (blockId) => {
        setConfigured(blockId);
        panel.current?.showPopover();
      }),
    [editor, insert, components],
  );
  const shown = configured === undefined ? undefined : editor.blocks.get(configured);
  const bind = useCallback(
    (layer: HTMLDivElement) => {
      const labelOf = labelsOf(insert);
      const overlay = bindOverlay(layer, editor, labelOf);
      const { chrome } = overlay;
      const unbind = [
        bindChrome(chrome, editor, overlay, (menu, blockId) => refresh(editor, menu, blockId)),
        bindDrag(chrome, editor, labelOf, overlay),
        overlay.unbind,
      ];
      return () => {
        for (const run of unbind) run();
      };
    },
    [editor, insert],
  );
  const blockId = useCallback(() => element.current?.dataset.ffTarget, []);
  const chrome = (
    <>
      <button
        type="button"
        data-ff-handle=""
        aria-haspopup="menu"
        aria-label="Block options"
        popoverTarget={menu}
        tabIndex={-1}
      >
        <Icon path={iconPaths.cog} />
      </button>
      <button
        type="button"
        data-ff-insert=""
        aria-haspopup="menu"
        aria-label="Insert below"
        popoverTarget={inserting}
        tabIndex={-1}
      >
        <Icon path={iconPaths.plus} />
      </button>
      <div data-ff-grip="" aria-hidden="true">
        {dots([5, 11], [3, 8, 13])}
      </div>
      <div id={menu} popover="auto" role="menu" data-ff-menu="">
        <fieldset>
          <legend>Turn into</legend>
          {kinds.map((item) => (
            <Item key={item.label} entry={item} />
          ))}
        </fieldset>
        {actions.map((item) => (
          <Item key={item.label} entry={item} />
        ))}
      </div>
      <div id={inserting} popover="auto" role="menu" data-ff-menu="">
        {inserts.map((item) => (
          <Item key={item.label} entry={item} />
        ))}
      </div>
      <div
        ref={panel}
        popover="auto"
        role="dialog"
        aria-label="Block settings"
        data-ff-menu=""
        data-ff-panel=""
      >
        {shown !== undefined && (
          <Settings key={configured} editor={editor} block={shown} components={components} />
        )}
      </div>
    </>
  );
  return (
    <div ref={bind} data-ff-overlay="">
      <div ref={element} data-ff-chrome="">
        {render === undefined ? chrome : render({ chrome, blockId })}
      </div>
      <div data-ff-drop="" hidden />
    </div>
  );
});
