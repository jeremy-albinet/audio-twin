/** Slow-drifting holographic blobs behind every page, like the Wrapped thermal globe. */
export function Background() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute -left-[20vw] top-[-10vh] h-[60vh] w-[60vh] animate-drift-a rounded-full bg-coral/45 blur-[90px]" />
      <div className="absolute right-[-15vw] top-[20vh] h-[55vh] w-[55vh] animate-drift-b rounded-full bg-lilac/40 blur-[100px]" />
      <div className="absolute bottom-[-20vh] left-[10vw] h-[60vh] w-[60vh] animate-drift-c rounded-full bg-cyan/35 blur-[110px]" />
      <div className="absolute bottom-[-10vh] right-[5vw] h-[45vh] w-[45vh] animate-drift-a rounded-full bg-moss/55 blur-[100px]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgb(14_14_14/0.5)_75%)]" />
    </div>
  );
}
