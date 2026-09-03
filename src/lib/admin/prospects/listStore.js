/**
 * Saved sweep lists. Secret key only, same as prospectStore — RLS on these
 * tables has no policies, so access runs through here behind requireAdmin().
 */

import { createAdminClient } from "@/services/database/admin";
import { raise } from "./setupError";

/** Every saved list, newest first, with its size. */
export async function listLists() {
  const db = createAdminClient();
  const { data, error } = await db
    .from("prospect_lists")
    .select("id, name, created_at, prospect_list_members(count)")
    .order("created_at", { ascending: false });
  if (error) raise(error, "listLists");
  return (data || []).map((l) => ({
    id: l.id,
    name: l.name,
    created_at: l.created_at,
    // PostgREST returns an aggregate relation as [{ count }].
    size: l.prospect_list_members?.[0]?.count ?? 0,
  }));
}

/** Create a list and return it. Name is trimmed; blank falls back to a date. */
export async function createList(name) {
  const clean = String(name || "").trim().slice(0, 80) ||
    `Sweep ${new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
  const { data, error } = await createAdminClient()
    .from("prospect_lists").insert({ name: clean }).select("id, name, created_at").single();
  if (error) raise(error, "createList");
  return { ...data, size: 0 };
}

/** Rename. Returns nothing — the caller re-reads. */
export async function renameList(listId, name) {
  const clean = String(name || "").trim().slice(0, 80);
  if (!clean) throw new Error("A list needs a name");
  const { error } = await createAdminClient()
    .from("prospect_lists")
    .update({ name: clean, updated_at: new Date().toISOString() })
    .eq("id", listId);
  if (error) raise(error, "renameList");
}

/**
 * Delete a list.
 *
 * ⚠️ THIS DROPS THE MEMBERSHIP, NOT THE BUSINESSES. The cascade is on
 * prospect_list_members only, so the advertisers — and everything we recorded
 * about contacting them — survive in prospect_businesses and reappear in any
 * other list that holds them.
 */
export async function deleteList(listId) {
  const { error } = await createAdminClient()
    .from("prospect_lists").delete().eq("id", listId);
  if (error) raise(error, "deleteList");
}

/** Add businesses to a list. Idempotent — re-sweeping a list is safe. */
export async function addMembers(listId, rows) {
  if (!listId || !rows.length) return;
  const { error } = await createAdminClient()
    .from("prospect_list_members")
    .upsert(
      rows.map((r) => ({ list_id: listId, page_id: r.page_id, found_via: r.found_via })),
      { onConflict: "list_id,page_id", ignoreDuplicates: true },
    );
  if (error) raise(error, "addMembers");
}
