"use client";

import { useState, useTransition } from "react";
import { updateDetailsAction } from "@/app/actions";
import { CityPicker } from "@/components/CityPicker";
import { ErrorText, Field, JoinDateTip, MonthYear } from "@/components/FormFields";
import { MAX_SELF_CHANGES, WRAPPED_REFERENCE_DATE } from "@/lib/constants";
import { cityLabel, joinLabel, listenTimeLabel, signLabel } from "@/lib/text";
import { LISTEN_TIMES, SIGNS, type City, type ListenTime, type SelfDetails, type Sign } from "@/lib/types";
import { ageAt, parseBirthDate, signFromDate } from "@/lib/zodiac";

const MAX_BIRTH = `${WRAPPED_REFERENCE_DATE.getUTCFullYear() - 13}-12-01`;

/** "About you" from the find flow, editable: a wrong birthday means your twin's card never fits you. */
export function EditDetails({ self, changesLeft }: { self: SelfDetails; changesLeft: number }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const [birthDate, setBirthDate] = useState("");
  const [sign, setSign] = useState<Sign>(self.sign);
  const [city, setCity] = useState<City | null>(self.city);
  const [joinUnsure, setJoinUnsure] = useState(self.joinYear === null);
  const [joinMonth, setJoinMonth] = useState(self.joinMonth?.toString() ?? "");
  const [joinYear, setJoinYear] = useState(self.joinYear?.toString() ?? "");
  const [listenTime, setListenTime] = useState<ListenTime | "">(self.listenTime ?? "");

  const birth = parseBirthDate(birthDate);
  const age = birth ? ageAt(birth, WRAPPED_REFERENCE_DATE) : self.age;
  const joined = joinLabel(self.joinYear, self.joinMonth);

  function save() {
    setError(null);
    if (birthDate && !birth) return setError("That birthday doesn't look right.");
    if (age < 13) return setError("You need to be at least 13 to use this app.");
    if (!city) return setError("Pick your city from the suggestions.");
    if (!joinUnsure && (!joinMonth || !joinYear)) return setError("Pick when you joined, or choose Not sure.");
    startTransition(async () => {
      const result = await updateDetailsAction({
        birthDate: birthDate || null,
        sign,
        cityId: city.id,
        joinYear: joinUnsure ? null : Number(joinYear),
        joinMonth: joinUnsure ? null : Number(joinMonth),
        listenTime: listenTime || null,
      });
      if (!result.ok) return setError(result.error);
      setSaved(true);
      setOpen(false);
    });
  }

  return (
    <section className="card flex flex-col gap-4 p-5">
      <div className="flex flex-col gap-1">
        <h2 className="display text-lg">Your details</h2>
        <p className="text-sm text-white/70">
          What your twin&rsquo;s Wrapped card says about you. If something&rsquo;s wrong, your twin can&rsquo;t find you,
          so fix it here.
        </p>
      </div>

      {!open && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <Summary label="Age on Wrapped" value={String(self.age)} />
          <Summary label="Star sign" value={signLabel(self.sign)} />
          <Summary label="Where you live" value={cityLabel(self.city)} span />
          <Summary label="Joined Spotify" value={joined ?? "Not sure"} />
          <Summary label="Usually listens" value={self.listenTime ? listenTimeLabel(self.listenTime) : "Not sure"} />
        </dl>
      )}

      {saved && !open && (
        <p role="status" className="text-sm text-lime">
          Saved. We&rsquo;re looking for your twin again with your new details.
        </p>
      )}

      {!open ? (
        changesLeft > 0 ? (
          <button
            onClick={() => {
              setSaved(false);
              setOpen(true);
            }}
            className="pill pill-secondary self-start"
          >
            Edit my details
          </button>
        ) : (
          <p className="text-xs text-muted">
            You&rsquo;ve changed your details {MAX_SELF_CHANGES} times, the most allowed. To change them again, delete your
            data below and start over.
          </p>
        )
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-x-4 gap-y-5">
            <Field label="Birthday" span hint={`Leave it empty to keep your age (${self.age}). We never keep your birthday.`}>
              <input
                type="date"
                className="field"
                value={birthDate}
                max={MAX_BIRTH}
                min="1925-01-01"
                onChange={(e) => {
                  setBirthDate(e.target.value);
                  const next = parseBirthDate(e.target.value);
                  if (next) setSign(signFromDate(next.month, next.day));
                }}
              />
            </Field>
            <Field label="Age on Wrapped">
              <div className="field cursor-default">{age}</div>
            </Field>
            <Field label="Star sign" hint="Change it if you're on a cusp.">
              <select className="field" value={sign} onChange={(e) => setSign(e.target.value as Sign)}>
                {SIGNS.map((s) => (
                  <option key={s} value={s}>
                    {signLabel(s)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Where you live" span>
              <CityPicker value={city} onChange={setCity} placeholder="Your city" />
            </Field>
            <Field label="Joined Spotify" span>
              <div className="flex flex-col gap-2">
                {!joinUnsure && (
                  <MonthYear
                    month={joinMonth}
                    year={joinYear}
                    onChange={(m, y) => {
                      setJoinMonth(m);
                      setJoinYear(y);
                    }}
                  />
                )}
                <div>
                  <button type="button" className="chip" aria-pressed={joinUnsure} onClick={() => setJoinUnsure(!joinUnsure)}>
                    Not sure
                  </button>
                </div>
                <JoinDateTip />
              </div>
            </Field>
            <Field label="Usually listens" span>
              <div className="flex flex-wrap gap-2">
                {LISTEN_TIMES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    className="chip"
                    aria-pressed={listenTime === t}
                    onClick={() => setListenTime(listenTime === t ? "" : t)}
                  >
                    {listenTimeLabel(t)}
                  </button>
                ))}
                <button type="button" className="chip" aria-pressed={listenTime === ""} onClick={() => setListenTime("")}>
                  Not sure
                </button>
              </div>
            </Field>
          </div>
          <ErrorText error={error} />
          <p className="text-xs text-muted">
            Saving uses 1 of your {changesLeft} remaining {changesLeft === 1 ? "change" : "changes"}. A match you already
            have stays as it is.
          </p>
          <div className="flex gap-2">
            <button onClick={save} disabled={pending} className="pill pill-primary flex-1 disabled:opacity-50">
              {pending ? "Saving…" : "Save"}
            </button>
            <button onClick={() => setOpen(false)} disabled={pending} className="pill pill-ghost">
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function Summary({ label, value, span }: { label: string; value: string; span?: boolean }) {
  return (
    <div className={`flex flex-col gap-0.5 ${span ? "col-span-2" : ""}`}>
      <dt className="label">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}
