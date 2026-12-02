export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex flex-1 items-center justify-center py-24" role="status">
      <div className="relative grid size-16 place-items-center">
        <span className="absolute inset-0 animate-pulse-ring rounded-full border-2 border-lilac" />
        <span className="size-4 rounded-full bg-lime" />
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
