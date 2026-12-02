"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isDemoMode, isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { contactsUpdateSchema, selfUpdateSchema, submissionSchema } from "@/lib/validation";
import { DEMO_COOKIE, DEMO_USERS, requireAdmin, requireUser, safeNext } from "@/server/auth";
import * as closest from "@/server/closest";
import * as service from "@/server/service";

// Actions change data, so they ask the Auth server rather than trust the token alone.
const STRICT = { strict: true };

export type ActionResult = { ok: true } | { ok: false; error: string };

export async function submitTwinAction(payload: unknown): Promise<ActionResult> {
  const user = await requireUser("/find", STRICT);
  const parsed = submissionSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Some details are missing." };
  }
  try {
    return await service.createSubmission(user.id, parsed.data);
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Something went wrong saving your details. Please try again." };
  }
}

export async function updateDetailsAction(payload: unknown): Promise<ActionResult> {
  const user = await requireUser("/settings", STRICT);
  const parsed = selfUpdateSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Some details are missing." };
  }
  try {
    const result = await service.updateSelfDetails(user.id, parsed.data);
    if (result.ok) refresh();
    return result;
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Something went wrong saving your details. Please try again." };
  }
}

export async function updateContactsAction(payload: unknown): Promise<ActionResult> {
  const user = await requireUser("/settings", STRICT);
  const parsed = contactsUpdateSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Some details are missing." };
  }
  try {
    const result = await service.updateContacts(user.id, parsed.data);
    if (result.ok) refresh();
    return result;
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Something went wrong saving your contacts. Please try again." };
  }
}

function matchIdFrom(formData: FormData): string {
  return String(formData.get("matchId") ?? "");
}

export async function acceptMatchAction(formData: FormData): Promise<void> {
  const user = await requireUser("/status", STRICT);
  await service.acceptMatch(user.id, matchIdFrom(formData));
  refresh();
}

export async function declineMatchAction(formData: FormData): Promise<void> {
  const user = await requireUser("/status", STRICT);
  await service.declineMatch(user.id, matchIdFrom(formData));
  refresh();
}

export async function reportMatchAction(formData: FormData): Promise<void> {
  const user = await requireUser("/status", STRICT);
  const reason = String(formData.get("reason") ?? "").trim() || "Not my twin";
  await service.reportMatch(user.id, matchIdFrom(formData), reason);
  refresh();
}

export async function feedbackAction(formData: FormData): Promise<void> {
  const user = await requireUser("/status", STRICT);
  await service.giveFeedback(user.id, matchIdFrom(formData), formData.get("wasTwin") === "yes");
}

export async function deleteMyDataAction(): Promise<void> {
  const user = await requireUser("/settings", STRICT);
  await service.deleteUserData(user.id);
  await signOutAction();
}

export async function signOutAction(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  } else {
    (await cookies()).delete(DEMO_COOKIE);
  }
  redirect("/");
}

export async function demoSignInAction(formData: FormData): Promise<void> {
  if (!isDemoMode()) redirect("/signin");
  const id = String(formData.get("user") ?? "");
  if (!(DEMO_USERS as readonly string[]).includes(id)) redirect("/signin");
  (await cookies()).set(DEMO_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/" });
  redirect(safeNext(String(formData.get("next") ?? "")));
}

export async function simulateTwinAction(): Promise<void> {
  if (!isDemoMode()) return;
  const user = await requireUser("/status", STRICT);
  await service.simulateTwin(user.id);
  refresh();
}

// ---------------------------------------------------------------- closest users

function personIdFrom(formData: FormData): string {
  return String(formData.get("personId") ?? "");
}

export async function closestOnAction(): Promise<void> {
  const user = await requireUser("/closest", STRICT);
  await closest.setClosestOptIn(user.id, true);
  redirect("/closest");
}

export async function closestOffAction(): Promise<void> {
  const user = await requireUser("/closest", STRICT);
  await closest.setClosestOptIn(user.id, false);
  refresh();
}

export async function pickClosestAction(formData: FormData): Promise<ActionResult> {
  const user = await requireUser("/closest", STRICT);
  const result = await closest.pickClosest(user.id, personIdFrom(formData));
  refresh();
  return result.ok ? { ok: true } : result;
}

export async function unpickClosestAction(formData: FormData): Promise<void> {
  const user = await requireUser("/closest", STRICT);
  await closest.unpickClosest(user.id, personIdFrom(formData));
  refresh();
}

export async function endClosestMatchAction(formData: FormData): Promise<void> {
  const user = await requireUser("/closest", STRICT);
  await closest.endClosestMatch(user.id, matchIdFrom(formData));
  refresh();
}

export async function reportClosestMatchAction(formData: FormData): Promise<void> {
  const user = await requireUser("/closest", STRICT);
  const reason = String(formData.get("reason") ?? "").trim() || "Reported";
  await closest.reportClosestMatch(user.id, matchIdFrom(formData), reason);
  refresh();
}

// ---------------------------------------------------------------- admin

/** Admin: look for a match for everyone still searching (after a matching-rule change). */
export async function rematchAction(): Promise<{ made: number }> {
  await requireAdmin();
  const made = await service.rematchSearching();
  refresh();
  return { made };
}
