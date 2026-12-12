const bar = 'rounded bg-neutral-200';

export function EditorSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading the editor"
      className="animate-pulse motion-reduce:animate-none"
    >
      <div className={`${bar} mb-1 h-9 w-4/5`} />
      <div className={`${bar} mb-6 h-9 w-1/2`} />
      <div className={`${bar} mb-3 h-4 w-3/5`} />
      <div className={`${bar} mb-3 h-4 w-2/5`} />
      <div className={`${bar} mt-5 mb-3 h-7 w-1/4`} />
      <div className={`${bar} mb-3 h-4 w-1/3`} />
      <div className={`${bar} mb-6 h-28 w-full rounded-lg`} />
      <div className={`${bar} mb-3 h-14 w-full`} />
      <div className={`${bar} mb-2 h-4 w-full`} />
      <div className={`${bar} h-4 w-1/2`} />
    </div>
  );
}
