import { useId } from 'react';

const input = 'rounded border border-neutral-300 px-3 py-2 text-base';

export function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (message === undefined) return null;
  return (
    <p id={id} className="text-sm text-red-700">
      {message}
    </p>
  );
}

export function TextField({
  label,
  name,
  defaultValue,
  error,
  type = 'text',
  rows,
}: {
  label: string;
  name: string;
  defaultValue: string;
  error: string | undefined;
  type?: 'text' | 'date';
  rows?: number;
}) {
  const inputId = useId();
  const errorId = useId();
  const control = {
    id: inputId,
    'aria-invalid': error !== undefined,
    'aria-describedby': error === undefined ? undefined : errorId,
  };
  return (
    <>
      <label htmlFor={inputId} className="flex flex-col gap-1 text-sm">
        {label}
        {rows === undefined ? (
          <input
            type={type}
            name={name}
            defaultValue={defaultValue}
            className={input}
            {...control}
          />
        ) : (
          <textarea
            name={name}
            rows={rows}
            defaultValue={defaultValue}
            className={`${input} font-mono`}
            {...control}
          />
        )}
      </label>
      <FieldError id={errorId} message={error} />
    </>
  );
}
