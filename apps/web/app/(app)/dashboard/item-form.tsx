export function Alert({ error }: { error: string | null }) {
  if (error === null) return null;
  return (
    <p role="alert" className="text-sm text-red-700">
      {error}
    </p>
  );
}

export function ItemVersion({ item }: { item: { id: string; updatedAt: string } }) {
  return (
    <>
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="updatedAt" value={item.updatedAt} />
    </>
  );
}
