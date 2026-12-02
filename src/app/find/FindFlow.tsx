"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { submitTwinAction } from "@/app/actions";
import { CityPicker } from "@/components/CityPicker";
import { FIRST_JOIN_YEAR, MAX_EDITS_FOR_AUTO_REVEAL, MONTHS, WRAPPED_REFERENCE_DATE, WRAPPED_YEAR } from "@/lib/constants";
import { normalizeHandle, PLATFORM_IDS, PLATFORMS, type Platform } from "@/lib/contacts";
import { readTwinCards } from "@/lib/ocr/browser";
import { CARD_LANGUAGES, getCardLanguage } from "@/lib/ocr/languages";
import {
  computeEditedFields,
  missedCardFact,
  parseTwinCardText,
  uncertainFields,
  type CardKind,
  type ParsedTwinCard,
  type TwinField,
} from "@/lib/ocr/parse";
import { cityLabel, joinLabel, listenTimeLabel, normalizeText, signLabel } from "@/lib/text";
import { LISTEN_TIMES, SIGNS, type City, type ListenTime, type Sign, type TwinCard } from "@/lib/types";
import { ageAt, parseBirthDate, signFromDate } from "@/lib/zodiac";

// ------------------------------------------------------------------ state

const STEPS = ["Upload", "Your twin", "About you", "Reach me", "Confirm"] as const;

interface TwinDraft {
  city: City | null;
  age: string;
  sign: Sign | "";
  listenTime: ListenTime | "";
  joinMonth: string;
  joinYear: string;
  artistA: string;
  artistB: string;
  genre: string;
  listeningAge: string;
  sharedArtists: string;
  songTitle: string;
  songArtist: string;
  songPlays: string;
}

interface SelfDraft {
  birthDate: string;
  sign: Sign | "";
  city: City | null;
  joinMonth: string;
  joinYear: string;
  joinUnsure: boolean;
  listenTime: ListenTime | "";
}

interface ContactDraft {
  key: number;
  platform: Platform;
  handle: string;
  isPreferred: boolean;
}

interface Upload {
  url: string;
  file: File;
  kind: CardKind | null;
}

const EMPTY_PARSED: ParsedTwinCard = {
  locationText: null,
  age: null,
  sign: null,
  listenTime: null,
  joinYear: null,
  joinMonth: null,
  artistA: null,
  artistB: null,
  genre: null,
  listeningAgeDecade: null,
  sharedArtistCount: null,
  songTitle: null,
  songArtist: null,
  songPlays: null,
  lang: null,
};

function draftFrom(parsed: ParsedTwinCard): TwinDraft {
  return {
    city: null,
    age: parsed.age?.toString() ?? "",
    sign: parsed.sign ?? "",
    listenTime: parsed.listenTime ?? "",
    joinMonth: parsed.joinMonth?.toString() ?? "",
    joinYear: parsed.joinYear?.toString() ?? "",
    artistA: parsed.artistA ?? "",
    artistB: parsed.artistB ?? "",
    genre: parsed.genre ?? "",
    listeningAge: parsed.listeningAgeDecade?.toString() ?? "",
    sharedArtists: parsed.sharedArtistCount?.toString() ?? "",
    songTitle: parsed.songTitle ?? "",
    songArtist: parsed.songArtist ?? "",
    songPlays: parsed.songPlays?.toString() ?? "",
  };
}

const optionalNumber = (value: string) => (value ? Number(value) : null);

/** The draft as a twin card, for the same "confirmed by OCR" rule the server uses. */
function cardFrom(d: TwinDraft, city: City, lang: string): TwinCard {
  return {
    city,
    age: Number(d.age),
    sign: (d.sign || "aries") as Sign,
    listenTime: d.listenTime || null,
    joinYear: optionalNumber(d.joinYear),
    joinMonth: optionalNumber(d.joinMonth),
    artistA: d.artistA.trim() || null,
    artistB: d.artistB.trim() || null,
    genre: d.genre.trim() || null,
    listeningAgeDecade: optionalNumber(d.listeningAge),
    sharedArtistCount: optionalNumber(d.sharedArtists),
    songTitle: d.songTitle.trim() || null,
    songArtist: d.songArtist.trim() || null,
    songPlays: optionalNumber(d.songPlays),
    lang,
  };
}

/** Fields the user changed away from a value OCR did read (for the "edited" hints). */
function changedFields(parsed: ParsedTwinCard, d: TwinDraft, autoCity: City | null): Set<TwinField> {
  const changed = new Set<TwinField>();
  const differs = (ocr: string | number | null, value: string) =>
    ocr !== null && normalizeText(String(ocr)) !== normalizeText(value);
  const ocrCityName = parsed.locationText?.split(",")[0] ?? null;
  if (ocrCityName && d.city && d.city.id !== autoCity?.id && normalizeText(ocrCityName) !== normalizeText(d.city.name)) {
    changed.add("location");
  }
  if (differs(parsed.age, d.age)) changed.add("age");
  if (differs(parsed.sign, d.sign)) changed.add("sign");
  if (differs(parsed.listenTime, d.listenTime)) changed.add("listenTime");
  if (differs(parsed.joinMonth, d.joinMonth) || differs(parsed.joinYear, d.joinYear)) changed.add("join");
  if (differs(parsed.artistA, d.artistA) || differs(parsed.artistB, d.artistB)) changed.add("artists");
  if (differs(parsed.genre, d.genre)) changed.add("genre");
  if (differs(parsed.listeningAgeDecade, d.listeningAge)) changed.add("listeningAge");
  if (differs(parsed.sharedArtistCount, d.sharedArtists)) changed.add("sharedArtists");
  if (
    differs(parsed.songTitle, d.songTitle) ||
    differs(parsed.songArtist, d.songArtist) ||
    differs(parsed.songPlays, d.songPlays)
  ) {
    changed.add("song");
  }
  return changed;
}

const subscribeNothing = () => () => {};

/** The browser's language if we support it for Wrapped cards, else English. */
function useBrowserCardLanguage(): string {
  const browser = useSyncExternalStore(
    subscribeNothing,
    () => navigator.language.slice(0, 2).toLowerCase(),
    () => "en",
  );
  return getCardLanguage(browser).code;
}

const YEARS = Array.from({ length: WRAPPED_YEAR - FIRST_JOIN_YEAR + 1 }, (_, i) => WRAPPED_YEAR - i);
const DECADES = [10, 20, 30, 40, 50, 60, 70, 80, 90];
const MAX_BIRTH = `${WRAPPED_REFERENCE_DATE.getUTCFullYear() - 13}-12-01`;

// ------------------------------------------------------------------ component

export function FindFlow() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Upload + OCR
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [ocrText, setOcrText] = useState("");
  const [parsed, setParsed] = useState<ParsedTwinCard>(EMPTY_PARSED);
  const [uncertain, setUncertain] = useState<Set<TwinField>>(new Set());
  const [preview, setPreview] = useState<string | null>(null);
  const [autoCity, setAutoCity] = useState<City | null>(null);
  const [pickedLang, setPickedLang] = useState<string | null>(null);
  const browserLang = useBrowserCardLanguage();
  const cardLang = getCardLanguage(pickedLang ?? browserLang);
  const fileInput = useRef<HTMLInputElement>(null);

  // Drafts
  const [twin, setTwin] = useState<TwinDraft>(draftFrom(EMPTY_PARSED));
  const [self, setSelf] = useState<SelfDraft>({
    birthDate: "",
    sign: "",
    city: null,
    joinMonth: "",
    joinYear: "",
    joinUnsure: false,
    listenTime: "",
  });
  const [contacts, setContacts] = useState<ContactDraft[]>([
    { key: 1, platform: "instagram", handle: "", isPreferred: true },
  ]);
  const [note, setNote] = useState("");
  const [autoReveal, setAutoReveal] = useState(false);
  const [privacy, setPrivacy] = useState(false);

  const changed = useMemo(() => changedFields(parsed, twin, autoCity), [parsed, twin, autoCity]);
  // Optional connection-card facts OCR found (the card usually shows two).
  const factsRead = [parsed.genre, parsed.sharedArtistCount, parsed.songTitle, parsed.listeningAgeDecade].filter(
    (value) => value !== null,
  ).length;
  const cityRenamed = Boolean(
    autoCity &&
      twin.city?.id === autoCity.id &&
      parsed.locationText &&
      normalizeText(parsed.locationText.split(",")[0]) !== normalizeText(autoCity.name),
  );
  const updateTwin = (patch: Partial<TwinDraft>) => setTwin((t) => ({ ...t, ...patch }));
  const updateSelf = (patch: Partial<SelfDraft>) => setSelf((s) => ({ ...s, ...patch }));
  const setTwinCity = useMemo(() => (city: City | null) => setTwin((t) => ({ ...t, city })), []);

  // -------------------------------------------------------------- upload

  async function handleFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    const added = [...list].filter((f) => f.type.startsWith("image/")).slice(0, 3);
    if (added.length === 0) return setError("Please choose screenshot images.");
    const all = [...uploads.map((u) => u.file), ...added].slice(-3);
    setError(null);
    setProgress(0);
    try {
      const result = await readTwinCards(all, cardLang.tesseract, setProgress);
      uploads.forEach((u) => URL.revokeObjectURL(u.url));
      setUploads(all.map((file, i) => ({ file, url: URL.createObjectURL(file), kind: result.kinds[i] })));
      if (!result.kinds.some((k) => k !== "unknown")) {
        setError("We couldn't find a Wrapped twin card in that image. Try a full, uncropped screenshot, or enter the details yourself.");
        return;
      }
      const card = parseTwinCardText(result.text, cardLang.code);
      setAutoCity(null);
      setOcrText(result.text);
      setParsed(card);
      setUncertain(new Set(uncertainFields(card, result.words)));
      setTwin(draftFrom(card));
      setStep(1);
    } catch (e) {
      console.error(e);
      setError("Reading the screenshot failed. Check your connection and try again, or enter the details yourself.");
    } finally {
      setProgress(null);
    }
  }

  function enterManually() {
    setAutoCity(null);
    setParsed(EMPTY_PARSED);
    setUncertain(new Set());
    setOcrText("");
    setTwin(draftFrom(EMPTY_PARSED));
    setError(null);
    setStep(1);
  }

  // -------------------------------------------------------------- validation per step

  const selfBirth = parseBirthDate(self.birthDate);
  const selfAge = selfBirth ? ageAt(selfBirth, WRAPPED_REFERENCE_DATE) : null;

  function validate(current: number): string | null {
    if (current === 1) {
      if (!twin.city) return "Pick your twin's city from the suggestions.";
      const age = Number(twin.age);
      if (!Number.isInteger(age) || age < 13 || age > 99) return "Enter your twin's age (13–99).";
      if (!twin.sign) return "Pick your twin's star sign.";
      if (Boolean(twin.joinMonth) !== Boolean(twin.joinYear)) return "Pick both the month and year your twin joined.";
    }
    if (current === 2) {
      if (!selfBirth || selfAge === null) return "Enter your birthday.";
      if (selfAge < 13) return "You need to be at least 13 to use this app.";
      if (selfAge > 99) return "Check your birthday.";
      if (!self.sign) return "Pick your star sign.";
      if (!self.city) return "Pick your city from the suggestions.";
      if (!self.joinUnsure && (!self.joinMonth || !self.joinYear)) return "Pick when you joined, or choose Not sure.";
    }
    if (current === 3) {
      const filled = contacts.filter((c) => c.handle.trim());
      if (filled.length === 0) return "Add at least one way for your twin to reach you.";
      const bad = filled.find((c) => !normalizeHandle(c.platform, c.handle));
      if (bad) return `That ${PLATFORMS[bad.platform].label} handle doesn't look right.`;
    }
    if (current === 4 && !privacy) return "Please accept the privacy policy to continue.";
    return null;
  }

  function next() {
    const problem = validate(step);
    if (problem) return setError(problem);
    setError(null);
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function back() {
    setError(null);
    setStep((s) => Math.max(0, s - 1));
  }

  // The card's language: what we recognised, else what the user picked.
  const twinLang = parsed.lang ?? cardLang.code;
  // Fields not confirmed by OCR, same rule the server uses for auto-reveal.
  const unconfirmed = twin.city
    ? computeEditedFields(parsed, cardFrom(twin, twin.city, twinLang), autoCity?.id).length
    : 0;

  function submit() {
    const problem = validate(4);
    if (problem) return setError(problem);
    setError(null);
    const filled = contacts.filter((c) => c.handle.trim());
    const { city, ...card } = cardFrom(twin, twin.city!, twinLang);
    const payload = {
      ocrText,
      twin: { ...card, cityId: city.id },
      self: {
        birthDate: self.birthDate,
        sign: self.sign,
        cityId: self.city!.id,
        joinYear: self.joinUnsure ? null : Number(self.joinYear),
        joinMonth: self.joinUnsure ? null : Number(self.joinMonth),
        listenTime: self.listenTime || null,
      },
      contacts: filled.map((c) => ({
        platform: c.platform,
        handle: c.handle,
        isPreferred: c.isPreferred || (filled.every((x) => !x.isPreferred) && c === filled[0]),
      })),
      contactNote: note.trim() || null,
      autoRevealConsent: autoReveal,
      privacyConsent: privacy,
    };
    startTransition(async () => {
      const result = await submitTwinAction(payload);
      if (result.ok) router.push("/status");
      else setError(result.error);
    });
  }

  // -------------------------------------------------------------- render

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col px-5 pb-10">
      <ProgressBar step={step} />

      {step === 0 && (
        <section className="flex animate-rise flex-col gap-6 pt-6">
          <StepHeader
            eyebrow="Step 1"
            title="Add your twin card"
            body="Upload both audio twin screenshots from your Wrapped: the “close to” one and “How you’re connected”. Screenshots of the story and the images from “Share this story” both work."
          />
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="card-lang" className="label">
                Your Wrapped&rsquo;s language
              </label>
              <select
                id="card-lang"
                className="field w-auto min-w-36 py-2 text-sm"
                value={cardLang.code}
                onChange={(e) => setPickedLang(e.target.value)}
                disabled={progress !== null}
              >
                {CARD_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.name}
                  </option>
                ))}
              </select>
            </div>
            <span className="text-xs text-muted">
              Not listed? Pick English. We&rsquo;ll read what we can and you fill in the rest.
            </span>
          </div>
          <label
            className={`card flex cursor-pointer flex-col items-center gap-4 border-2 border-dashed border-white/20 px-6 py-12 text-center transition hover:border-lime ${progress !== null ? "pointer-events-none" : ""}`}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFiles(e.dataTransfer.files);
            }}
          >
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => {
                handleFiles(e.target.files);
                e.target.value = "";
              }}
            />
            {progress === null ? (
              <>
                <div className="glow-ring size-20 text-3xl" aria-hidden>
                  ↑
                </div>
                <span className="display text-lg">Choose screenshots</span>
                <span className="text-sm text-white/60">Read on your device. Your screenshots never get uploaded.</span>
              </>
            ) : (
              <>
                <div className="relative grid size-20 place-items-center">
                  <span className="absolute inset-0 animate-pulse-ring rounded-full border-2 border-lilac" />
                  <span className="display text-lime">{Math.round(progress * 100)}%</span>
                </div>
                <span className="display text-lg">Reading your cards…</span>
                <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-white/10">
                  <div className="h-full bg-lime transition-all" style={{ width: `${progress * 100}%` }} />
                </div>
              </>
            )}
          </label>
          {uploads.length > 0 && <Thumbnails uploads={uploads} onOpen={setPreview} />}
          <ErrorText error={error} />
          <button onClick={enterManually} className="pill pill-ghost self-center text-sm underline underline-offset-4">
            Enter details manually instead
          </button>
        </section>
      )}

      {step === 1 && (
        <section className="flex animate-rise flex-col gap-6 pt-6">
          <StepHeader
            eyebrow="Step 2"
            title="Your twin, according to Wrapped"
            body={
              ocrText
                ? "Check these match your screenshots. Yellow ones we weren't sure about."
                : "Copy what your Wrapped twin card says."
            }
          />
          {uploads.length > 0 && <Thumbnails uploads={uploads} onOpen={setPreview} />}
          {changed.size > 0 && (
            <p className="rounded-xl border border-warn/50 bg-warn/10 px-4 py-3 text-sm text-warn">
              Make sure this matches your screenshot exactly. Wrong details mean we can&rsquo;t find your twin.
            </p>
          )}

          <div className="grid grid-cols-2 gap-x-4 gap-y-5">
            <Field label="Your audio twin is close to" span flag={flag("location")}>
              <CityPicker
                value={twin.city}
                onChange={setTwinCity}
                onAutoResolve={setAutoCity}
                initialQuery={parsed.locationText ?? ""}
                autoResolve={Boolean(parsed.locationText)}
                placeholder="e.g. Brussels, Belgium"
              />
              {cityRenamed && (
                <span className="text-xs text-warn">
                  Your card says &ldquo;{parsed.locationText}&rdquo;. Check we picked the right place.
                </span>
              )}
            </Field>
            <Field label="Age" flag={flag("age")}>
              <input
                className={`field ${uncertainClass("age")}`}
                inputMode="numeric"
                value={twin.age}
                onChange={(e) => updateTwin({ age: e.target.value.replace(/\D/g, "").slice(0, 2) })}
                placeholder="24"
              />
            </Field>
            <Field label="Star sign" flag={flag("sign")}>
              <select className={`field ${uncertainClass("sign")}`} value={twin.sign} onChange={(e) => updateTwin({ sign: e.target.value as Sign })}>
                <option value="">Pick…</option>
                {SIGNS.map((s) => (
                  <option key={s} value={s}>
                    {signLabel(s)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Usually listens" flag={flag("listenTime")}>
              <select
                className={`field ${uncertainClass("listenTime")}`}
                value={twin.listenTime}
                onChange={(e) => updateTwin({ listenTime: e.target.value as ListenTime })}
              >
                <option value="">—</option>
                {LISTEN_TIMES.map((t) => (
                  <option key={t} value={t}>
                    {listenTimeLabel(t)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Listening ages both in" flag={flag("listeningAge")}>
              <select
                className={`field ${uncertainClass("listeningAge")}`}
                value={twin.listeningAge}
                onChange={(e) => updateTwin({ listeningAge: e.target.value })}
              >
                <option value="">—</option>
                {DECADES.map((d) => (
                  <option key={d} value={d}>
                    {d}s
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Joined Spotify" span flag={flag("join")}>
              <MonthYear
                month={twin.joinMonth}
                year={twin.joinYear}
                className={uncertainClass("join")}
                onChange={(joinMonth, joinYear) => updateTwin({ joinMonth, joinYear })}
              />
            </Field>
            <Field label="You two hop from… to…" span flag={flag("artists")}>
              <div className="flex items-center gap-2">
                <input
                  className={`field ${uncertainClass("artists")}`}
                  value={twin.artistA}
                  onChange={(e) => updateTwin({ artistA: e.target.value })}
                  placeholder="Artist"
                  maxLength={100}
                />
                <span className="text-lime" aria-hidden>
                  →
                </span>
                <input
                  className={`field ${uncertainClass("artists")}`}
                  value={twin.artistB}
                  onChange={(e) => updateTwin({ artistB: e.target.value })}
                  placeholder="Artist"
                  maxLength={100}
                />
              </div>
            </Field>
            <Field label="Shared top genre" flag={flag("genre")}>
              <input
                className={`field ${uncertainClass("genre")}`}
                value={twin.genre}
                onChange={(e) => updateTwin({ genre: e.target.value })}
                placeholder="Hyperpop"
                maxLength={100}
              />
            </Field>
            <Field label="Top artists in common" flag={flag("sharedArtists")}>
              <input
                className={`field ${uncertainClass("sharedArtists")}`}
                inputMode="numeric"
                value={twin.sharedArtists}
                onChange={(e) => updateTwin({ sharedArtists: e.target.value.replace(/\D/g, "").slice(0, 3) })}
                placeholder="17"
              />
            </Field>
            <Field label="Song you both played" span flag={flag("song")}>
              <div className="flex flex-col gap-2">
                <input
                  className={`field ${uncertainClass("song")}`}
                  value={twin.songTitle}
                  onChange={(e) => updateTwin({ songTitle: e.target.value })}
                  placeholder="Song"
                  maxLength={100}
                  aria-label="Song title"
                />
                <div className="flex items-center gap-2">
                  <span className="text-sm text-white/60">by</span>
                  <input
                    className={`field flex-1 ${uncertainClass("song")}`}
                    value={twin.songArtist}
                    onChange={(e) => updateTwin({ songArtist: e.target.value })}
                    placeholder="Artist"
                    maxLength={100}
                    aria-label="Song artist"
                  />
                  <span className="whitespace-nowrap text-sm text-white/60">over</span>
                  <input
                    className={`field w-20 ${uncertainClass("song")}`}
                    inputMode="numeric"
                    value={twin.songPlays}
                    onChange={(e) => updateTwin({ songPlays: e.target.value.replace(/\D/g, "").slice(0, 5) })}
                    placeholder="49"
                    aria-label="Times played"
                  />
                </div>
              </div>
            </Field>
            {ocrText && missedCardFact(parsed) ? (
              <p className="col-span-2 -mt-2 text-xs text-warn">
                Your connection card usually shows two of these, and we{" "}
                {factsRead === 0 ? "couldn’t read any" : "could only read one"}. Add any that are on your card.
              </p>
            ) : (
              <p className="col-span-2 -mt-2 text-xs text-muted">
                Your connection card shows a couple of these, and which ones varies. Fill in the ones on your card and
                leave the rest empty.
              </p>
            )}
          </div>
          <ErrorText error={error} />
          <Nav onBack={back} onNext={next} />
        </section>
      )}

      {step === 2 && (
        <section className="flex animate-rise flex-col gap-6 pt-6">
          <StepHeader
            eyebrow="Step 3"
            title="Now, about you"
            body="Your twin's card describes you. Fill in what it would say. We keep your age and sign, never your birthday."
          />
          <div className="grid grid-cols-2 gap-x-4 gap-y-5">
            <Field label="Birthday" span>
              <input
                type="date"
                className="field"
                value={self.birthDate}
                max={MAX_BIRTH}
                min="1925-01-01"
                onChange={(e) => {
                  const birth = parseBirthDate(e.target.value);
                  updateSelf({ birthDate: e.target.value, sign: birth ? signFromDate(birth.month, birth.day) : self.sign });
                }}
              />
            </Field>
            <Field label="Age on Wrapped">
              <div className="field cursor-default">{selfAge ?? "—"}</div>
            </Field>
            <Field label="Star sign" hint="Change it if you're on a cusp.">
              <select className="field" value={self.sign} onChange={(e) => updateSelf({ sign: e.target.value as Sign })}>
                <option value="">Pick…</option>
                {SIGNS.map((s) => (
                  <option key={s} value={s}>
                    {signLabel(s)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Where you live" span>
              <CityPicker value={self.city} onChange={(city) => updateSelf({ city })} placeholder="Your city" />
            </Field>
            <Field label="Joined Spotify" span>
              <div className="flex flex-col gap-2">
                {!self.joinUnsure && (
                  <MonthYear
                    month={self.joinMonth}
                    year={self.joinYear}
                    onChange={(joinMonth, joinYear) => updateSelf({ joinMonth, joinYear })}
                  />
                )}
                <div>
                  <button
                    type="button"
                    className="chip"
                    aria-pressed={self.joinUnsure}
                    onClick={() => updateSelf({ joinUnsure: !self.joinUnsure })}
                  >
                    Not sure
                  </button>
                </div>
                <JoinDateTip />
              </div>
            </Field>
            <Field label="Usually listens" span hint="Your own Wrapped shows this. Skip it if you're not sure.">
              <div className="flex flex-wrap gap-2">
                {LISTEN_TIMES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    className="chip"
                    aria-pressed={self.listenTime === t}
                    onClick={() => updateSelf({ listenTime: self.listenTime === t ? "" : t })}
                  >
                    {listenTimeLabel(t)}
                  </button>
                ))}
                <button
                  type="button"
                  className="chip"
                  aria-pressed={self.listenTime === ""}
                  onClick={() => updateSelf({ listenTime: "" })}
                >
                  Not sure
                </button>
              </div>
            </Field>
          </div>
          <ErrorText error={error} />
          <Nav onBack={back} onNext={next} />
        </section>
      )}

      {step === 3 && (
        <section className="flex animate-rise flex-col gap-6 pt-6">
          <StepHeader
            eyebrow="Step 4"
            title="How should your twin reach you?"
            body="Only your twin sees these, and only after you match. Add as many as you like and star your favourite."
          />
          <div className="flex flex-col gap-3">
            {contacts.map((contact) => (
              <ContactRow
                key={contact.key}
                contact={contact}
                canRemove={contacts.length > 1}
                onChange={(patch) =>
                  setContacts((list) =>
                    list.map((c) =>
                      c.key === contact.key
                        ? { ...c, ...patch }
                        : patch.isPreferred
                          ? { ...c, isPreferred: false }
                          : c,
                    ),
                  )
                }
                onRemove={() => setContacts((list) => list.filter((c) => c.key !== contact.key))}
              />
            ))}
            {contacts.length < 8 && (
              <button
                type="button"
                className="pill pill-secondary self-start"
                onClick={() =>
                  setContacts((list) => [
                    ...list,
                    { key: Date.now(), platform: nextPlatform(list), handle: "", isPreferred: false },
                  ])
                }
              >
                + Add another
              </button>
            )}
          </div>
          <Field label="A note for your twin (optional)" span hint={`${note.length}/140`}>
            <textarea
              className="field min-h-20 resize-none font-sans font-medium text-white"
              maxLength={140}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="DM me on Insta, I check it way more"
            />
          </Field>
          <ErrorText error={error} />
          <Nav onBack={back} onNext={next} />
        </section>
      )}

      {step === 4 && (
        <section className="flex animate-rise flex-col gap-6 pt-6">
          <StepHeader eyebrow="Last step" title="Ready to search?" body="Here's what we'll look for." />
          <div className="card grid grid-cols-2 gap-4 p-5">
            <Summary label="Your twin is close to" value={twin.city ? cityLabel(twin.city) : "—"} span />
            <Summary label="Age · sign" value={`${twin.age} · ${twin.sign ? signLabel(twin.sign) : "—"}`} />
            <Summary
              label="Joined"
              value={joinLabel(twin.joinYear ? Number(twin.joinYear) : null, twin.joinMonth ? Number(twin.joinMonth) : null) ?? "—"}
            />
            {twin.artistA && twin.artistB && <Summary label="Artist path" value={`${twin.artistA} → ${twin.artistB}`} span />}
          </div>
          <div className="card grid grid-cols-2 gap-4 p-5">
            <Summary label="You" value={`${selfAge ?? "—"} · ${self.sign ? signLabel(self.sign) : "—"}`} />
            <Summary label="From" value={self.city ? cityLabel(self.city) : "—"} />
            <Summary
              label="Your twin can reach you on"
              span
              value={contacts
                .filter((c) => c.handle.trim())
                .map((c) => PLATFORMS[c.platform].label)
                .join(", ")}
            />
          </div>

          <label className="card flex cursor-pointer gap-4 p-5">
            <input type="checkbox" className="mt-1 size-5 accent-lime" checked={autoReveal} onChange={(e) => setAutoReveal(e.target.checked)} />
            <span className="flex flex-col gap-1.5">
              <span className="font-bold">Show my contacts to a strong mutual match automatically</span>
              <span className="text-sm text-white/65">
                If both your cards match each other (80%+), you&rsquo;ll see each other&rsquo;s handles right away. If
                you leave this off, you&rsquo;ll both tap &ldquo;Yes&rdquo; first.
              </span>
              {autoReveal && unconfirmed > MAX_EDITS_FOR_AUTO_REVEAL && (
                <span className="text-sm text-warn">
                  Several twin details weren&rsquo;t read from your screenshots, so we&rsquo;ll still ask you both to
                  accept first.
                </span>
              )}
            </span>
          </label>

          <label className="flex cursor-pointer gap-4 px-1">
            <input type="checkbox" className="mt-1 size-5 accent-lime" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} />
            <span className="text-sm text-white/80">
              I agree to the{" "}
              <Link href="/privacy" target="_blank" className="text-lime underline">
                Privacy Policy
              </Link>{" "}
              and{" "}
              <Link href="/terms" target="_blank" className="text-lime underline">
                Terms
              </Link>
              , and I understand my match will see the contacts I added.
            </span>
          </label>

          <ErrorText error={error} />
          <Nav onBack={back} onNext={submit} nextLabel={pending ? "Saving…" : "Start searching"} busy={pending} />
        </section>
      )}

      {preview && (
        <button
          className="fixed inset-0 z-50 grid place-items-center bg-black/85 p-6"
          onClick={() => setPreview(null)}
          aria-label="Close preview"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="Your screenshot" className="max-h-full max-w-full rounded-2xl" />
        </button>
      )}
    </div>
  );

  function flag(field: TwinField): "uncertain" | "edited" | null {
    if (changed.has(field)) return "edited";
    if (ocrText && (uncertain.has(field) || (field === "location" && cityRenamed))) return "uncertain";
    return null;
  }

  function uncertainClass(field: TwinField): string {
    return flag(field) === "uncertain" ? "field-uncertain" : "";
  }
}

function nextPlatform(list: ContactDraft[]): Platform {
  const used = new Set(list.map((c) => c.platform));
  return PLATFORM_IDS.find((p) => !used.has(p) && p !== "whatsapp" && p !== "other") ?? "other";
}

// ------------------------------------------------------------------ pieces

function ProgressBar({ step }: { step: number }) {
  return (
    <div className="flex gap-1.5 pt-2" aria-label={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}>
      {STEPS.map((name, i) => (
        <div key={name} className="h-1 flex-1 overflow-hidden rounded-full bg-white/15">
          <div className={`h-full rounded-full bg-lime transition-all duration-500 ${i <= step ? "w-full" : "w-0"}`} />
        </div>
      ))}
    </div>
  );
}

function StepHeader({ eyebrow, title, body }: { eyebrow: string; title: string; body: string }) {
  return (
    <header className="flex flex-col gap-2">
      <span className="text-sm text-lime">{eyebrow}</span>
      <h1 className="display text-3xl">{title}</h1>
      <p className="text-sm leading-relaxed text-white/70">{body}</p>
    </header>
  );
}

/** Gmail search for mail from Spotify. The oldest result is usually the welcome email. */
const GMAIL_SPOTIFY_SEARCH = "https://mail.google.com/mail/u/0/#search/from%3Aspotify.com";

/**
 * Spotify doesn't show the sign-up date anywhere (only its days-long data
 * download has it), but the first email Spotify sent is a quick stand-in.
 */
function JoinDateTip() {
  return (
    <details className="text-xs text-muted">
      <summary className="w-fit cursor-pointer text-lime underline-offset-2 hover:underline">
        How do I find this?
      </summary>
      <p className="mt-1.5 leading-relaxed">
        Spotify doesn&rsquo;t show it anywhere, but your first email from them is a good guide.{" "}
        <a href={GMAIL_SPOTIFY_SEARCH} target="_blank" rel="noopener noreferrer" className="text-lime underline">
          Search Gmail for Spotify emails
        </a>{" "}
        and go to the last page for the oldest one, usually &ldquo;Welcome to Spotify&rdquo;. In other mail apps,
        search for &ldquo;Spotify&rdquo; and scroll to the oldest. Month and year is all we need.
      </p>
    </details>
  );
}

function Field({
  label,
  children,
  span,
  hint,
  flag,
}: {
  label: string;
  children: ReactNode;
  span?: boolean;
  hint?: string;
  flag?: "uncertain" | "edited" | null;
}) {
  // The label names the group, so screen readers announce it with the inputs inside.
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId} className={`flex flex-col gap-1.5 ${span ? "col-span-2" : ""}`}>
      <div className="flex items-center justify-between gap-2">
        <span id={labelId} className="label">
          {label}
        </span>
        {flag === "edited" && <span className="text-xs font-semibold text-warn">edited</span>}
        {flag === "uncertain" && <span className="text-xs font-semibold text-warn">double-check</span>}
      </div>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </div>
  );
}

function MonthYear({
  month,
  year,
  onChange,
  className = "",
}: {
  month: string;
  year: string;
  onChange: (month: string, year: string) => void;
  className?: string;
}) {
  return (
    <div className="flex gap-2">
      <select className={`field ${className}`} value={month} onChange={(e) => onChange(e.target.value, year)} aria-label="Month">
        <option value="">Month</option>
        {MONTHS.map((m, i) => (
          <option key={m} value={i + 1}>
            {m.slice(0, 3)}
          </option>
        ))}
      </select>
      <select className={`field ${className}`} value={year} onChange={(e) => onChange(month, e.target.value)} aria-label="Year">
        <option value="">Year</option>
        {YEARS.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </div>
  );
}

function ContactRow({
  contact,
  canRemove,
  onChange,
  onRemove,
}: {
  contact: ContactDraft;
  canRemove: boolean;
  onChange: (patch: Partial<ContactDraft>) => void;
  onRemove: () => void;
}) {
  const info = PLATFORMS[contact.platform];
  const valid = contact.handle.trim() ? normalizeHandle(contact.platform, contact.handle) !== null : null;
  return (
    <div className="card flex flex-col gap-2 p-3">
      <div className="flex items-center gap-2">
        <select
          className="field flex-1 px-3 text-sm"
          value={contact.platform}
          onChange={(e) => onChange({ platform: e.target.value as Platform })}
          aria-label="Platform"
        >
          {PLATFORM_IDS.map((p) => (
            <option key={p} value={p}>
              {PLATFORMS[p].label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => onChange({ isPreferred: true })}
          className={`grid size-10 shrink-0 place-items-center rounded-full text-xl ${contact.isPreferred ? "text-lime" : "text-white/30 hover:text-white/70"}`}
          aria-pressed={contact.isPreferred}
          aria-label="Preferred contact"
          title="Preferred"
        >
          ★
        </button>
        {canRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="grid size-10 shrink-0 place-items-center rounded-full text-white/40 hover:text-coral"
            aria-label="Remove"
          >
            ✕
          </button>
        )}
      </div>
      <input
        className={`field text-sm ${valid === false ? "field-invalid" : ""}`}
        value={contact.handle}
        placeholder={info.placeholder}
        onChange={(e) => onChange({ handle: e.target.value })}
        aria-label={`${info.label} handle`}
        autoCapitalize="none"
        autoCorrect="off"
      />
      {valid === false && <span className="px-1 text-xs text-coral">That doesn&rsquo;t look like a valid {info.label} handle.</span>}
      {info.sensitive && (
        <span className="px-1 text-xs text-warn">Heads up: your phone number will be visible to your match.</span>
      )}
    </div>
  );
}

function Thumbnails({ uploads, onOpen }: { uploads: Upload[]; onOpen: (url: string) => void }) {
  const labels: Record<CardKind, string> = { location: "Location card", connection: "Connection card", unknown: "Not recognised" };
  return (
    <div className="flex gap-3">
      {uploads.map((u) => (
        <button key={u.url} onClick={() => onOpen(u.url)} className="group relative w-24 overflow-hidden rounded-xl border border-line">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={u.url} alt="" className="aspect-[9/19] w-full object-cover transition group-hover:scale-105" />
          {u.kind && (
            <span
              className={`absolute inset-x-1 bottom-1 rounded-md px-1 py-0.5 text-[10px] font-bold ${u.kind === "unknown" ? "bg-coral text-ink" : "bg-lime text-ink"}`}
            >
              {labels[u.kind]}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

function Summary({ label, value, span }: { label: string; value: string; span?: boolean }) {
  return (
    <div className={`flex flex-col gap-1 ${span ? "col-span-2" : ""}`}>
      <span className="label">{label}</span>
      <span className="value text-base">{value || "—"}</span>
    </div>
  );
}

function Nav({ onBack, onNext, nextLabel = "Next", busy }: { onBack: () => void; onNext: () => void; nextLabel?: string; busy?: boolean }) {
  return (
    <div className="mt-2 flex items-center justify-between gap-3">
      <button type="button" onClick={onBack} className="pill pill-ghost">
        ← Back
      </button>
      <button type="button" onClick={onNext} disabled={busy} className="pill pill-primary min-w-40">
        {nextLabel}
      </button>
    </div>
  );
}

function ErrorText({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-xl border border-coral/50 bg-coral/10 px-4 py-3 text-sm text-coral">
      {error}
    </p>
  );
}
