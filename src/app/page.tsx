import Link from "next/link";
import { LogoMark } from "@/components/Logo";

const STEPS = [
  {
    title: "Upload your twin card",
    body: "Screenshot the two audio twin stories from your Wrapped. We read them on your phone. The images never leave it.",
  },
  {
    title: "Tell us about you",
    body: "Your birthday, city and when you joined. That's what your twin's card says about you.",
  },
  {
    title: "Say hi when you both say yes",
    body: "When your twin signs up too, we match you. Your handles are only ever shown to your match, never to anyone browsing.",
  },
];

export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col items-center px-5">
      <section className="flex min-h-[78dvh] w-full flex-col items-center justify-center gap-10 py-10 text-center">
        <div className="glow-ring size-36 animate-rise">
          <LogoMark size={84} />
        </div>
        <div className="flex animate-rise flex-col items-center gap-4 [animation-delay:120ms]">
          <p className="text-lg text-lime">Wrapped says your audio twin is out there.</p>
          <h1 className="display max-w-3xl text-[2.6rem] sm:text-6xl">
            Let&rsquo;s actually <span className="text-lime">find them.</span>
          </h1>
          <p className="max-w-md text-base text-white/75">
            Upload your twin card. When your twin uploads theirs, we match the two of you and show each other how to
            say hi.
          </p>
        </div>
        <div className="flex animate-rise flex-col items-center gap-3 [animation-delay:240ms]">
          <Link href="/find" className="pill pill-primary min-w-60 text-lg">
            Find my twin
          </Link>
          <span className="text-xs text-muted">Free. Takes about a minute.</span>
        </div>
      </section>

      <section className="grid w-full gap-4 pb-10 sm:grid-cols-3" aria-label="How it works">
        {STEPS.map((step, i) => (
          <article key={step.title} className="card flex flex-col gap-3 p-6">
            <span className="display text-3xl text-lime">0{i + 1}</span>
            <h2 className="display text-lg">{step.title}</h2>
            <p className="text-sm leading-relaxed text-white/70">{step.body}</p>
          </article>
        ))}
      </section>

      <section className="card mb-6 grid w-full max-w-3xl gap-6 p-6 sm:grid-cols-[auto_1fr] sm:items-center sm:p-8">
        <div className="glow-ring mx-auto size-20">
          <span className="text-3xl" aria-hidden>
            🔒
          </span>
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="display text-xl">Private by design</h2>
          <p className="text-sm leading-relaxed text-white/70">
            Your twin only ever sees the handles you choose to share, and only once you&rsquo;re matched. We keep your age
            and star sign, never your birthday, and you can delete everything with one tap.
          </p>
        </div>
      </section>
    </div>
  );
}
