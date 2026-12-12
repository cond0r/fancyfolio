'use client';

import { catchError, type ErrorInfo } from 'next/error';
import type { ReactNode } from 'react';

function EditorFailed(
  { preview, onRetry }: { readonly preview: ReactNode; readonly onRetry: () => void },
  { reset }: ErrorInfo,
) {
  return (
    <>
      <div
        role="alert"
        className="mb-6 flex items-center justify-between gap-4 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
      >
        <span>
          The editor could not load.
          {preview !== null && ' The document below is read-only.'}
        </span>
        <button
          type="button"
          onClick={() => {
            onRetry();
            reset();
          }}
          className="rounded border border-red-300 bg-white px-3 py-1 hover:bg-red-100"
        >
          Retry
        </button>
      </div>
      {preview}
    </>
  );
}

export const EditorBoundary = catchError(EditorFailed);
