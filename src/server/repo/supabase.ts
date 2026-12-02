import "server-only";
import type { Contact, Platform } from "@/lib/contacts";
import { countryName } from "@/lib/country";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import type { City, ClosestMatch, ListenTime, Match, Sign, Submission } from "@/lib/types";
import type { MatchPatch, NewClosestMatch, NewMatch, NewSubmission, Repo } from "./types";

// All access goes through the service-role client, after the server has
// authorised the user. RLS (supabase/migrations) blocks direct client access.
// One client per server instance: it holds no per-user state, so there's no
// reason to rebuild it (and its auth helper) for every query.
let admin: ReturnType<typeof createSupabaseAdminClient> | undefined;
const db = () => (admin ??= createSupabaseAdminClient());

type Row = Record<string, unknown>;

function check<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(`Database error: ${result.error.message}`);
  return result.data;
}

/** Like check(), for list queries: no error means a (possibly empty) array. */
function rowsOf<T>(result: { data: T[] | null; error: { message: string } | null }): T[] {
  return check(result) ?? [];
}

function cityFrom(row: Row, prefix: "self" | "twin"): City {
  const country = String(row[`${prefix}_country`]);
  return {
    id: Number(row[`${prefix}_city_id`]),
    name: String(row[`${prefix}_city_name`]),
    country,
    countryName: countryName(country),
    lat: Number(row[`${prefix}_lat`]),
    lng: Number(row[`${prefix}_lng`]),
  };
}

function cityTo(city: City, prefix: "self" | "twin"): Row {
  return {
    [`${prefix}_city_id`]: city.id,
    [`${prefix}_city_name`]: city.name,
    [`${prefix}_country`]: city.country,
    [`${prefix}_lat`]: city.lat,
    [`${prefix}_lng`]: city.lng,
  };
}

const n = (value: unknown) => (value === null || value === undefined ? null : Number(value));
const s = (value: unknown) => (value === null || value === undefined ? null : String(value));

// What toSubmission reads. Leaves out ocr_raw (up to ~5 KB a row), which only
// gets written, so candidate lists stay small.
const SUBMISSION_COLUMNS =
  "id, user_id, status, created_at, edited_fields, auto_reveal, contact_note, closest_opt_in, self_changes, self_age, self_sign, self_city_id, self_city_name, self_country, self_lat, self_lng, self_join_year, self_join_month, self_listen_time, twin_age, twin_sign, twin_city_id, twin_city_name, twin_country, twin_lat, twin_lng, twin_join_year, twin_join_month, twin_listen_time, artist_a, artist_b, genre, listening_age_decade, shared_artist_count, song_title, song_artist, song_plays, card_lang";

function toSubmission(row: Row): Submission {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    self: {
      age: Number(row.self_age),
      sign: row.self_sign as Sign,
      city: cityFrom(row, "self"),
      joinYear: n(row.self_join_year),
      joinMonth: n(row.self_join_month),
      listenTime: s(row.self_listen_time) as ListenTime | null,
    },
    twin: {
      city: cityFrom(row, "twin"),
      age: Number(row.twin_age),
      sign: row.twin_sign as Sign,
      listenTime: s(row.twin_listen_time) as ListenTime | null,
      joinYear: n(row.twin_join_year),
      joinMonth: n(row.twin_join_month),
      artistA: s(row.artist_a),
      artistB: s(row.artist_b),
      genre: s(row.genre),
      listeningAgeDecade: n(row.listening_age_decade),
      sharedArtistCount: n(row.shared_artist_count),
      songTitle: s(row.song_title),
      songArtist: s(row.song_artist),
      songPlays: n(row.song_plays),
      lang: s(row.card_lang) ?? "en",
    },
    editedFields: (row.edited_fields as string[] | null) ?? [],
    autoReveal: Boolean(row.auto_reveal),
    status: row.status as Submission["status"],
    contactNote: s(row.contact_note),
    closestOptIn: Boolean(row.closest_opt_in),
    selfChanges: Number(row.self_changes ?? 0),
    createdAt: String(row.created_at),
  };
}

function toMatch(row: Row): Match {
  return {
    id: String(row.id),
    subA: String(row.sub_a),
    subB: String(row.sub_b),
    userA: String(row.user_a),
    userB: String(row.user_b),
    score: Number(row.score),
    kind: row.kind as Match["kind"],
    code: String(row.code),
    status: row.status as Match["status"],
    aAccepted: Boolean(row.a_accepted),
    bAccepted: Boolean(row.b_accepted),
    createdAt: String(row.created_at),
    expiresAt: String(row.expires_at),
  };
}

function toClosestMatch(row: Row): ClosestMatch {
  return {
    id: String(row.id),
    subA: String(row.sub_a),
    subB: String(row.sub_b),
    userA: String(row.user_a),
    userB: String(row.user_b),
    code: String(row.code),
    status: row.status as ClosestMatch["status"],
    createdAt: String(row.created_at),
  };
}

export const supabaseRepo: Repo = {
  async getSubmissionByUser(userId) {
    const row = check(await db().from("submissions").select(SUBMISSION_COLUMNS).eq("user_id", userId).maybeSingle());
    return row ? toSubmission(row) : null;
  },

  async getSubmission(id) {
    const row = check(await db().from("submissions").select(SUBMISSION_COLUMNS).eq("id", id).maybeSingle());
    return row ? toSubmission(row) : null;
  },

  async getSubmissions(ids) {
    if (ids.length === 0) return [];
    const rows = rowsOf(await db().from("submissions").select(SUBMISSION_COLUMNS).in("id", ids));
    return rows.map(toSubmission);
  },

  async insertSubmission(input: NewSubmission) {
    const row = check(
      await db()
        .from("submissions")
        .insert({
          user_id: input.userId,
          self_age: input.self.age,
          self_sign: input.self.sign,
          ...cityTo(input.self.city, "self"),
          self_join_year: input.self.joinYear,
          self_join_month: input.self.joinMonth,
          self_listen_time: input.self.listenTime,
          twin_age: input.twin.age,
          twin_sign: input.twin.sign,
          ...cityTo(input.twin.city, "twin"),
          twin_join_year: input.twin.joinYear,
          twin_join_month: input.twin.joinMonth,
          twin_listen_time: input.twin.listenTime,
          artist_a: input.twin.artistA,
          artist_b: input.twin.artistB,
          genre: input.twin.genre,
          listening_age_decade: input.twin.listeningAgeDecade,
          shared_artist_count: input.twin.sharedArtistCount,
          song_title: input.twin.songTitle,
          song_artist: input.twin.songArtist,
          song_plays: input.twin.songPlays,
          card_lang: input.twin.lang,
          contact_note: input.contactNote,
          ocr_raw: input.ocrRaw,
          edited_fields: input.editedFields,
          auto_reveal: input.autoReveal,
        })
        .select(SUBMISSION_COLUMNS)
        .single(),
    );
    // .single() errors (and check() throws) when no row comes back.
    return toSubmission(row as Row);
  },

  async setSubmissionStatus(id, status) {
    check(await db().from("submissions").update({ status, updated_at: new Date().toISOString() }).eq("id", id));
  },

  async updateSelf(id, self, selfChanges) {
    check(
      await db()
        .from("submissions")
        .update({
          self_age: self.age,
          self_sign: self.sign,
          ...cityTo(self.city, "self"),
          self_join_year: self.joinYear,
          self_join_month: self.joinMonth,
          self_listen_time: self.listenTime,
          self_changes: selfChanges,
          updated_at: new Date().toISOString(),
        })
        .eq("id", id),
    );
  },

  async transitionSubmission(id, from, to) {
    const rows = rowsOf(
      await db()
        .from("submissions")
        .update({ status: to, updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("status", from)
        .select("id"),
    );
    return rows.length === 1;
  },

  async findCandidates(subject) {
    // Values are validated ints and sign enums, so interpolating them is safe.
    const filter = [
      `and(self_age.eq.${subject.twin.age},self_sign.eq.${subject.twin.sign})`,
      `and(twin_age.eq.${subject.self.age},twin_sign.eq.${subject.self.sign})`,
    ].join(",");
    const rows = rowsOf(
      await db()
        .from("submissions")
        .select(SUBMISSION_COLUMNS)
        .eq("status", "searching")
        .neq("user_id", subject.userId)
        .or(filter)
        .limit(500),
    );
    return rows.map(toSubmission);
  },

  async listSearchingSubmissions() {
    // PostgREST returns at most 1000 rows a request, so page through.
    const PAGE = 1000;
    const all: Submission[] = [];
    for (let from = 0; ; from += PAGE) {
      const rows = rowsOf(
        await db().from("submissions").select(SUBMISSION_COLUMNS).eq("status", "searching").order("created_at").range(from, from + PAGE - 1),
      );
      all.push(...rows.map(toSubmission));
      if (rows.length < PAGE) return all;
    }
  },

  async setClosestOptIn(id, on) {
    check(await db().from("submissions").update({ closest_opt_in: on, updated_at: new Date().toISOString() }).eq("id", id));
  },

  async findClosestCandidates(subject, minAge, maxAge) {
    const rows = rowsOf(
      await db()
        .from("submissions")
        .select(SUBMISSION_COLUMNS)
        .eq("closest_opt_in", true)
        .eq("status", "searching")
        .neq("user_id", subject.userId)
        .gte("self_age", minAge)
        .lte("self_age", maxAge)
        .limit(500),
    );
    return rows.map(toSubmission);
  },

  async listClosestPicks(id) {
    const rows = rowsOf(await db().from("closest_picks").select("from_sub, to_sub").or(`from_sub.eq.${id},to_sub.eq.${id}`));
    return {
      outgoing: rows.filter((r) => r.from_sub === id).map((r) => String(r.to_sub)),
      incoming: rows.filter((r) => r.to_sub === id).map((r) => String(r.from_sub)),
    };
  },

  async insertClosestPick(from, to) {
    check(await db().from("closest_picks").upsert({ from_sub: from, to_sub: to }, { ignoreDuplicates: true }));
  },

  async deleteClosestPick(from, to) {
    check(await db().from("closest_picks").delete().eq("from_sub", from).eq("to_sub", to));
  },

  async deleteClosestPicksFor(id) {
    check(await db().from("closest_picks").delete().or(`from_sub.eq.${id},to_sub.eq.${id}`));
  },

  async insertClosestMatch(input: NewClosestMatch) {
    const result = await db()
      .from("closest_matches")
      .insert({ sub_a: input.subA, sub_b: input.subB, user_a: input.userA, user_b: input.userB, code: input.code })
      .select("*")
      .single();
    // 23505: the pair already has a row (both picked at the same moment, or matched before).
    if (result.error?.code === "23505") return null;
    return toClosestMatch(check(result));
  },

  async getClosestMatch(id) {
    const row = check(await db().from("closest_matches").select("*").eq("id", id).maybeSingle());
    return row ? toClosestMatch(row) : null;
  },

  async listClosestMatches(id) {
    const rows = rowsOf(
      await db()
        .from("closest_matches")
        .select("*")
        .or(`sub_a.eq.${id},sub_b.eq.${id}`)
        .order("created_at", { ascending: false }),
    );
    return rows.map(toClosestMatch);
  },

  async setClosestMatchStatus(id, status) {
    check(await db().from("closest_matches").update({ status }).eq("id", id));
  },

  async insertClosestReport(closestMatchId, reporterId, reason) {
    check(await db().from("reports").insert({ closest_match_id: closestMatchId, reporter_id: reporterId, reason }));
  },

  async getContacts(userId) {
    const rows = rowsOf(
      await db().from("contacts").select("platform, handle, is_preferred").eq("user_id", userId).order("created_at"),
    );
    return rows.map((r) => ({ platform: r.platform as Platform, handle: r.handle, isPreferred: r.is_preferred }));
  },

  async replaceContacts(userId, contacts: Contact[]) {
    check(await db().from("contacts").delete().eq("user_id", userId));
    if (contacts.length === 0) return;
    check(
      await db()
        .from("contacts")
        .insert(contacts.map((c) => ({ user_id: userId, platform: c.platform, handle: c.handle, is_preferred: c.isPreferred }))),
    );
  },

  async setContactNote(id, note) {
    check(await db().from("submissions").update({ contact_note: note, updated_at: new Date().toISOString() }).eq("id", id));
  },

  async insertMatch(input: NewMatch) {
    const row = check(
      await db()
        .from("matches")
        .insert({
          sub_a: input.subA,
          sub_b: input.subB,
          user_a: input.userA,
          user_b: input.userB,
          score: input.score,
          kind: input.kind,
          code: input.code,
          status: input.status,
          a_accepted: input.aAccepted,
          b_accepted: input.bAccepted,
          expires_at: input.expiresAt,
        })
        .select("*")
        .single(),
    );
    return toMatch(row);
  },

  async getMatch(id) {
    const row = check(await db().from("matches").select("*").eq("id", id).maybeSingle());
    return row ? toMatch(row) : null;
  },

  async getActiveMatchForUser(userId) {
    const rows = rowsOf(
      await db()
        .from("matches")
        .select("*")
        .or(`user_a.eq.${userId},user_b.eq.${userId}`)
        .in("status", ["pending", "revealed"])
        .order("created_at", { ascending: false })
        .limit(1),
    );
    return rows[0] ? toMatch(rows[0]) : null;
  },

  async updateMatch(id, patch: MatchPatch) {
    const row: Row = {};
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.aAccepted !== undefined) row.a_accepted = patch.aAccepted;
    if (patch.bAccepted !== undefined) row.b_accepted = patch.bAccepted;
    check(await db().from("matches").update(row).eq("id", id));
  },

  async transitionMatch(id, from, to) {
    const rows = rowsOf(await db().from("matches").update({ status: to }).eq("id", id).eq("status", from).select("id"));
    return rows.length === 1;
  },

  async listOverdueMatches(now, limit) {
    const rows = rowsOf(
      await db()
        .from("matches")
        .select("*")
        .eq("status", "pending")
        .lt("expires_at", now)
        .order("expires_at")
        .limit(limit),
    );
    return rows.map(toMatch);
  },

  async listRecentMatches(limit) {
    const rows = rowsOf(await db().from("matches").select("*").order("created_at", { ascending: false }).limit(limit));
    return rows.map(toMatch);
  },

  async countOverview() {
    const count = async (table: "submissions" | "matches" | "closest_matches", column: string, value: string | boolean) => {
      const { count: n, error } = await db().from(table).select("id", { count: "exact", head: true }).eq(column, value);
      if (error) throw new Error(`Database error: ${error.message}`);
      return n ?? 0;
    };
    const [searching, matched, pending, revealed, declined, expired, reported, optedIn, active, ended, closestReported] =
      await Promise.all([
        count("submissions", "status", "searching"),
        count("submissions", "status", "matched"),
        ...(["pending", "revealed", "declined", "expired", "reported"] as const).map((s) => count("matches", "status", s)),
        count("submissions", "closest_opt_in", true),
        ...(["active", "ended", "reported"] as const).map((s) => count("closest_matches", "status", s)),
      ]);
    return {
      submissions: { searching, matched },
      matches: { pending, revealed, declined, expired, reported },
      closest: { optedIn, matches: { active, ended, reported: closestReported } },
    };
  },

  async pastPartnerIds(submissionId) {
    const rows = rowsOf(
      await db().from("matches").select("sub_a, sub_b").or(`sub_a.eq.${submissionId},sub_b.eq.${submissionId}`),
    );
    return rows.map((r) => (r.sub_a === submissionId ? r.sub_b : r.sub_a));
  },

  async insertReport(matchId, reporterId, reason) {
    check(await db().from("reports").insert({ match_id: matchId, reporter_id: reporterId, reason }));
  },

  async upsertFeedback(matchId, userId, wasTwin) {
    check(await db().from("feedback").upsert({ match_id: matchId, user_id: userId, was_twin: wasTwin }));
  },

  async deleteUser(userId) {
    // Deleting the auth user cascades to every table (see the migration).
    const { error } = await db().auth.admin.deleteUser(userId);
    if (error) throw new Error(`Could not delete user: ${error.message}`);
  },
};
