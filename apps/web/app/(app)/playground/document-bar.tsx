import type { ChangeEvent } from 'react';

const control =
  'rounded border border-neutral-300 bg-white px-3 py-1 text-sm hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-50';

export function DocumentBar({
  ready,
  onExport,
  canImport,
  onImport,
  share,
}: {
  readonly ready: boolean;
  readonly onExport: () => void;
  readonly canImport: boolean;
  readonly onImport: (event: ChangeEvent<HTMLInputElement>) => void;
  readonly share?: { readonly copied: boolean; readonly onShare: () => void };
}) {
  return (
    <div
      role="toolbar"
      aria-label="Document"
      className="mb-8 flex flex-wrap items-center gap-2 border-b border-neutral-200 py-3 md:px-2"
    >
      <label
        className={`${control} cursor-pointer has-[:focus-visible]:outline-2 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50`}
      >
        Import .md
        <input
          type="file"
          accept=".md,text/markdown"
          onChange={onImport}
          disabled={!canImport}
          className="sr-only"
        />
      </label>
      <button type="button" onClick={onExport} disabled={!ready} className={control}>
        Export .md
      </button>
      {share !== undefined && (
        <button type="button" onClick={share.onShare} className={`${control} ml-auto`}>
          {share.copied ? 'Link copied' : 'Copy share link'}
        </button>
      )}
    </div>
  );
}
