"use client";

import { useState, useTransition } from "react";
import { updateContactsAction } from "@/app/actions";
import { contactProblem, ContactList, filledContacts, type ContactDraft } from "@/components/ContactFields";
import { ErrorText, Field } from "@/components/FormFields";
import { contactDisplay, PLATFORMS, type Contact } from "@/lib/contacts";

/** How your match reaches you: handles and the note, editable any time. */
export function EditContacts({ contacts, note }: { contacts: Contact[]; note: string | null }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [drafts, setDrafts] = useState<ContactDraft[]>([]);
  const [noteDraft, setNoteDraft] = useState("");

  function start() {
    setDrafts(contacts.map((c, i) => ({ key: i + 1, platform: c.platform, handle: contactDisplay(c), isPreferred: c.isPreferred })));
    setNoteDraft(note ?? "");
    setError(null);
    setSaved(false);
    setOpen(true);
  }

  function save() {
    const problem = contactProblem(drafts, "your match");
    if (problem) return setError(problem);
    setError(null);
    startTransition(async () => {
      const result = await updateContactsAction({ contacts: filledContacts(drafts), contactNote: noteDraft.trim() || null });
      if (!result.ok) return setError(result.error);
      setSaved(true);
      setOpen(false);
    });
  }

  return (
    <section className="card flex flex-col gap-4 p-5">
      <div className="flex flex-col gap-1">
        <h2 className="display text-lg">How your match reaches you</h2>
        <p className="text-sm text-white/70">Only your match sees these, and only once you&rsquo;ve both said yes.</p>
      </div>

      {!open ? (
        <>
          <ul className="flex flex-col gap-1.5 text-sm">
            {contacts.map((c) => (
              <li key={`${c.platform}-${c.handle}`} className="flex items-center gap-2">
                <span className="label w-24 shrink-0">{PLATFORMS[c.platform].label}</span>
                <span className="truncate font-semibold">{contactDisplay(c)}</span>
                {c.isPreferred && <span className="text-lime" aria-label="Preferred">★</span>}
              </li>
            ))}
          </ul>
          {note && <p className="text-sm text-white/70">&ldquo;{note}&rdquo;</p>}
          {saved && (
            <p role="status" className="text-sm text-lime">
              Saved.
            </p>
          )}
          <button onClick={start} className="pill pill-secondary self-start">
            Edit contacts
          </button>
        </>
      ) : (
        <div className="flex flex-col gap-5">
          <ContactList contacts={drafts} onChange={setDrafts} />
          <Field label="A note for your match (optional)" span hint={`${noteDraft.length}/140`}>
            <textarea
              className="field min-h-20 resize-none font-sans font-medium text-white"
              maxLength={140}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="DM me on Insta, I check it way more"
            />
          </Field>
          <ErrorText error={error} />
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
