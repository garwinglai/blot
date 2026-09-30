/**
 * Reading and writing `branding.locked_fields` without depending on it.
 *
 * ⚠️ THE COLUMN MAY NOT EXIST YET. It ships as a migration the owner runs by
 * hand (20260930_branding_locked_fields.sql). Until then every read comes back
 * as "nothing locked" and every write drops the key and saves the rest. A lock
 * is never the reason a save or an import fails.
 */
import { normalizeLocks } from "@/lib/brand/lockedFields";

let warned = false;

export function isMissingLocksColumn(error) {
  if (!error) return false;
  const text = `${error.message || ""} ${error.details || ""} ${error.hint || ""}`;
  return text.includes("locked_fields") && (error.code === "PGRST204" || error.code === "42703" || /column/i.test(text));
}

function warnOnce(where) {
  if (warned) return;
  warned = true;
  console.warn(`[brandingLocks] branding.locked_fields is missing (${where}). Locks are ignored until 20260930_branding_locked_fields.sql runs.`);
}

/** Update branding rows matching `column = value`, retrying without the locks if they have no column. */
export async function updateBranding(supabase, update, column, value) {
  const run = (row) => supabase.from("branding").update(row).eq(column, value);
  const result = await run(update);
  if (!("locked_fields" in update) || !isMissingLocksColumn(result?.error)) return result;
  warnOnce("write");
  const rest = { ...update };
  delete rest.locked_fields;
  return run(rest);
}

/** One branding row plus its locks, normalized. Missing column reads as no locks. */
export async function selectBrandingWithLocks(supabase, businessId, columns) {
  const read = (cols) => supabase.from("branding").select(cols).eq("business_id", businessId).maybeSingle();
  const first = await read(`${columns}, locked_fields`);
  if (!isMissingLocksColumn(first?.error)) {
    return { data: first?.data || null, error: first?.error || null, locks: normalizeLocks(first?.data?.locked_fields) };
  }
  warnOnce("read");
  const retry = await read(columns);
  return { data: retry?.data || null, error: retry?.error || null, locks: normalizeLocks(null) };
}

/** The account's locks, from the same profile row every brand-kit path resolves. */
export async function readUserLocks(supabase, userId) {
  try {
    const { data: profile } = await supabase
      .from("business_profiles")
      .select("id")
      .eq("user_id", userId)
      .order("last_scraped_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();
    if (!profile?.id) return normalizeLocks(null);
    return (await selectBrandingWithLocks(supabase, profile.id, "id")).locks;
  } catch (e) {
    console.error("[brandingLocks] lock read failed:", e.message);
    return normalizeLocks(null);
  }
}
