/**
 * Reads and writes for prospect_businesses. Secret key only — RLS on this table
 * has no policies, so every access runs through here behind requireAdmin().
 */

import { createAdminClient } from "@/services/database/admin";
import { raise } from "./setupError";

const PAGE = 1000;
const FIELDS =
  "page_id, page_name, category, page_likes, instagram_handle, instagram_source, " +
  "website_url, tiktok_handle, linkedin_slug, socials_checked_at, " +
  "contacted, contacted_linkedin, contacted_instagram, contacted_tiktok, contacted_at, " +
  "replied, replied_at";

/**
 * Every business in one list, biggest page first.
 *
 * ⚠️ Paged deliberately. PostgREST caps an unbounded .select() at 1000 rows and
 * returns them with no error, so an unpaged read would silently hide rows and
 * look complete doing it.
 *
 * The membership join is `!inner` with an eq filter, which keeps the ordering on
 * the TOP-LEVEL table — ordering inside an embedded resource would sort within
 * each group instead of across the list.
 */
export async function listProspects(listId) {
  if (!listId) return [];
  const db = createAdminClient();
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("prospect_businesses")
      .select(`${FIELDS}, prospect_list_members!inner(list_id)`)
      .eq("prospect_list_members.list_id", listId)
      .order("page_likes", { ascending: false, nullsFirst: false })
      .order("page_id", { ascending: true }) // stable tiebreak, or paging repeats rows
      .range(from, from + PAGE - 1);
    if (error) raise(error, "listProspects");
    // Drop the join artifact so the row shape stays flat for the UI.
    rows.push(...(data || []).map(({ prospect_list_members, ...r }) => r));
    if (!data || data.length < PAGE) return rows;
  }
}

/** Totals for one list: size, how many have a handle, how many are contacted. */
export async function countProspects(listId) {
  if (!listId) return { total: 0, withInstagram: 0, contacted: 0, needsSocials: 0 };
  const db = createAdminClient();
  const scoped = () =>
    db.from("prospect_businesses")
      .select("page_id, prospect_list_members!inner(list_id)", { count: "exact", head: true })
      .eq("prospect_list_members.list_id", listId);
  // Separate builders: a Supabase query builder is a single-use thenable.
  const [total, withIg, contacted, needsSocials] = await Promise.all([
    scoped(),
    // ⚠️ Empty string is not a handle. resolveInstagram writes "" to mean "we
    // paid to look and there is none", which keeps it out of the retry queue.
    scoped().not("instagram_handle", "is", null).neq("instagram_handle", ""),
    scoped().eq("contacted", true),
    scoped().is("socials_checked_at", null),
  ]);
  return {
    total: total.count || 0,
    withInstagram: withIg.count || 0,
    contacted: contacted.count || 0,
    needsSocials: needsSocials.count || 0,
  };
}

/**
 * Upsert a sweep batch. Returns which page_ids were NEW to the table, so the
 * caller can report honest progress — a keyword returning 30 ads by advertisers
 * we already hold has moved us zero rows closer to the target.
 */
export async function upsertProspects(rows) {
  if (!rows.length) return { added: 0 };
  const db = createAdminClient();
  const ids = rows.map((r) => r.page_id);
  const { data: existing } = await db
    .from("prospect_businesses").select("page_id").in("page_id", ids);
  const known = new Set((existing || []).map((r) => r.page_id));

  // ⚠️ Never overwrite a good handle with a blank one, and never touch the
  // contact columns. A later keyword surfacing the same advertiser must not
  // null out a handle the paid resolver found, nor un-tick an outreach box.
  const payload = rows.map((r) => {
    const { instagram_handle, instagram_source, ...rest } = r;
    const base = { ...rest, updated_at: new Date().toISOString() };
    return instagram_handle ? { ...base, instagram_handle, instagram_source } : base;
  });
  const { error } = await db.from("prospect_businesses").upsert(payload, { onConflict: "page_id" });
  if (error) raise(error, "upsertProspects");
  return { added: ids.filter((id) => !known.has(id)).length };
}

/** Businesses in this list still missing a handle, biggest first. */
export async function listMissingInstagram(listId, limit) {
  const db = createAdminClient();
  let q = db.from("prospect_businesses").select("page_id, page_name, prospect_list_members!inner(list_id)");
  if (listId) q = q.eq("prospect_list_members.list_id", listId);
  const { data, error } = await q
    .is("instagram_handle", null)
    .order("page_likes", { ascending: false, nullsFirst: false })
    .limit(limit);
  if (error) raise(error, "listMissingInstagram");
  return (data || []).map(({ page_id, page_name }) => ({ page_id, page_name }));
}

/** Write a resolved handle back. */
export async function setInstagram(pageId, handle, source) {
  const { error } = await createAdminClient()
    .from("prospect_businesses")
    .update({ instagram_handle: handle, instagram_source: source, updated_at: new Date().toISOString() })
    .eq("page_id", pageId);
  if (error) raise(error, "setInstagram");
}

/** The avatar band: plausibly a $50-200k/mo owner-operator rather than Walmart. */
const ICP_MIN = 500;
const ICP_MAX = 150000;

function socialsQuery(db, listId) {
  let q = db.from("prospect_businesses")
    .select("page_id, page_name, website_url, instagram_handle, instagram_source, prospect_list_members!inner(list_id)")
    .is("socials_checked_at", null);
  if (listId) q = q.eq("prospect_list_members.list_id", listId);
  return q;
}

const flatten = (data) => (data || []).map(({ prospect_list_members, ...r }) => r);

/**
 * Businesses in this list whose website has never been read, best prospects first.
 *
 * ⚠️ Not biggest first. Ordering by page_likes alone starts the paid run on the
 * largest pages (AliExpress, Walmart), which nobody will ever message.
 *
 * So the queue is tiered: everyone inside the avatar band first, everyone else
 * — the giants above it and the sub-500 dormant pages below it — only once the
 * band is exhausted. Nothing is excluded, it is just ordered by who is worth
 * reaching.
 */
export async function listMissingSocials(listId, limit) {
  const db = createAdminClient();
  const { data: icp, error } = await socialsQuery(db, listId)
    .gte("page_likes", ICP_MIN).lte("page_likes", ICP_MAX)
    .order("page_likes", { ascending: false })
    .limit(limit);
  if (error) raise(error, "listMissingSocials");
  const rows = flatten(icp);
  if (rows.length >= limit) return rows;

  // Band exhausted — fall through to everyone else, largest first.
  const { data: rest, error: restErr } = await socialsQuery(db, listId)
    .or(`page_likes.lt.${ICP_MIN},page_likes.gt.${ICP_MAX},page_likes.is.null`)
    .order("page_likes", { ascending: false, nullsFirst: false })
    .limit(limit - rows.length);
  if (restErr) raise(restErr, "listMissingSocials");
  return [...rows, ...flatten(rest)];
}

/**
 * Record what the website said.
 *
 * ⚠️ Always stamps socials_checked_at, even when nothing was found. Without it
 * a business with no TikTok is indistinguishable from one we never fetched, and
 * every re-run would re-read every site.
 *
 * ⚠️ Does not demote a verified Instagram. A handle from the paid companies
 * lookup was confirmed against the advertiser's own page_id. A website read is
 * strong but unverified, so it fills a gap rather than overwriting a better
 * answer. It does replace an ad_library handle, which is often wrong.
 */
export async function setSocials(pageId, { websiteUrl, instagram, tiktok, linkedin, keepInstagram }) {
  const patch = {
    socials_checked_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  if (websiteUrl) patch.website_url = websiteUrl;
  if (tiktok) patch.tiktok_handle = tiktok;
  if (linkedin) patch.linkedin_slug = linkedin;
  if (instagram && !keepInstagram) {
    patch.instagram_handle = instagram;
    patch.instagram_source = "website";
  }
  const { error } = await createAdminClient()
    .from("prospect_businesses").update(patch).eq("page_id", pageId);
  if (error) raise(error, "setSocials");
}
