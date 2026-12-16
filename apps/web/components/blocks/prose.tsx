import type { ReactNode } from 'react';

const headingSizes = ['text-3xl', 'text-2xl', 'text-xl', 'text-lg', 'text-base', 'text-base'];

export function Heading({
  level,
  children,
}: {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  children: ReactNode;
}) {
  const Tag = `h${level}` as const;
  return (
    <Tag className={`font-semibold tracking-tight ${headingSizes[level - 1]}`}>{children}</Tag>
  );
}

export function Quote({ children }: { children: ReactNode }) {
  return (
    <blockquote className="border-l-4 border-neutral-200 pl-4 text-neutral-600">
      {children}
    </blockquote>
  );
}

export function List({
  ordered,
  start,
  children,
}: {
  ordered: boolean;
  start?: number;
  children: ReactNode;
}) {
  return ordered ? (
    <ol start={start} className="list-decimal space-y-1 pl-6">
      {children}
    </ol>
  ) : (
    <ul className="list-disc space-y-1 pl-6">{children}</ul>
  );
}

export function CodeBlock({ children }: { children: ReactNode }) {
  return <pre className="overflow-x-auto rounded-md bg-neutral-100 p-4 text-sm">{children}</pre>;
}
