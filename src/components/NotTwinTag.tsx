/** Marks closest users and closest matches, so nobody mistakes them for their audio twin. */
export function NotTwinTag({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full bg-lilac px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink ${className}`}
      title="Not your audio twin: someone who comes close to your Wrapped card"
    >
      Not Twin
    </span>
  );
}
