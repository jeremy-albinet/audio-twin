"use client";

import { normalizeHandle, PLATFORM_IDS, PLATFORMS, type Platform } from "@/lib/contacts";

// Contact fields shared by the find flow and Settings.

export interface ContactDraft {
  key: number;
  platform: Platform;
  handle: string;
  isPreferred: boolean;
}

export const MAX_CONTACTS = 8;

export function nextPlatform(list: ContactDraft[]): Platform {
  const used = new Set(list.map((c) => c.platform));
  return PLATFORM_IDS.find((p) => !used.has(p) && p !== "whatsapp" && p !== "other") ?? "other";
}

/** The contacts that have a handle, with one starred (the first, if none was). */
export function filledContacts(list: ContactDraft[]): Array<{ platform: Platform; handle: string; isPreferred: boolean }> {
  const filled = list.filter((c) => c.handle.trim());
  const starred = filled.some((c) => c.isPreferred);
  return filled.map((c, i) => ({ platform: c.platform, handle: c.handle, isPreferred: c.isPreferred || (!starred && i === 0) }));
}

/** The first contact that won't save, as an error message. */
export function contactProblem(list: ContactDraft[], who = "your twin"): string | null {
  const filled = list.filter((c) => c.handle.trim());
  if (filled.length === 0) return `Add at least one way for ${who} to reach you.`;
  const bad = filled.find((c) => !normalizeHandle(c.platform, c.handle));
  return bad ? `That ${PLATFORMS[bad.platform].label} handle doesn't look right.` : null;
}

/** The editable list: platform, star, remove, handle, plus "Add another". */
export function ContactList({ contacts, onChange }: { contacts: ContactDraft[]; onChange: (next: ContactDraft[]) => void }) {
  return (
    <div className="flex flex-col gap-3">
      {contacts.map((contact) => (
        <ContactRow
          key={contact.key}
          contact={contact}
          canRemove={contacts.length > 1}
          onChange={(patch) =>
            onChange(
              contacts.map((c) =>
                c.key === contact.key ? { ...c, ...patch } : patch.isPreferred ? { ...c, isPreferred: false } : c,
              ),
            )
          }
          onRemove={() => {
            const rest = contacts.filter((c) => c.key !== contact.key);
            // Keep a star: removing the starred one moves it to the first left.
            onChange(contact.isPreferred && rest.length > 0 ? rest.map((c, i) => ({ ...c, isPreferred: i === 0 })) : rest);
          }}
        />
      ))}
      {contacts.length < MAX_CONTACTS && (
        <button
          type="button"
          className="pill pill-secondary self-start"
          onClick={() => onChange([...contacts, { key: Date.now(), platform: nextPlatform(contacts), handle: "", isPreferred: false }])}
        >
          + Add another
        </button>
      )}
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
