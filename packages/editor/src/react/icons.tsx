export function Icon({ path }: { readonly path: string }) {
  return (
    <svg
      aria-hidden="true"
      data-ff-icon=""
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}
