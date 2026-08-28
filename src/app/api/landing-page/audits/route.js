/**
 * GET /api/landing-page/audits — this user's page reads, newest first.
 *
 * ⚠️ THE PRUNE LIVES HERE, AND THAT IS THE WHOLE RETENTION MECHANISM. The panel tells the owner
 * their audits are kept for 30 days, so something has to make that true. Doing it on read means no
 * cron and no new infrastructure, and it is correct for everyone who ever opens the panel. It is
 * deliberately best-effort: a failed delete must never cost someone their history list.
 *
 * A LIGHT PROJECTION ON PURPOSE. The dropdown needs a label and a date, not thirty full reports
 * with their prose and findings. The detail route loads one when it is opened.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { deletePageShots } from "@/services/analysis/onDemand/pageShots";

export const RETENTION_DAYS = 30;

const LIST_FIELDS = "id, url, verdict, status, objective, product_id, created_at, findings";
const MAX_ROWS = 50;

export async function GET() {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await prune(supabase, user.id);

  // ⚠️ ALWAYS BOUNDED. An unbounded .select() truncates at 1000 rows with no error, so a limit
  // here is what makes "newest 50" a decision rather than an accident of PostgREST's default.
  const { data, error } = await supabase
    .from("landing_page_audits")
    .select(LIST_FIELDS)
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(MAX_ROWS);

  if (error) {
    console.error("[landing-page/audits] list failed:", error.message);
    return NextResponse.json({ error: "Couldn't load your past analyses." }, { status: 500 });
  }

  // Counts, not the findings themselves — the dropdown shows "2 critical" without carrying the prose.
  const audits = (data || []).map(({ findings, ...row }) => ({
    ...row,
    finding_count: (findings || []).length,
    critical_count: (findings || []).filter((f) => f.severity === "critical").length,
  }));

  return NextResponse.json({ audits, retentionDays: RETENTION_DAYS });
}

/**
 * Drop this user's expired audits, pictures included.
 *
 * ⚠️ SELECT THE PATHS FIRST. Deleting the rows first would leave the blobs with nothing pointing at
 * them, and nothing else walks the bucket — an orphan created here is an orphan forever. The order
 * is the whole point of this function existing rather than a delete inline.
 *
 * ⚠️ BLOBS BEFORE ROWS, AND THE FAILURE MODES ARE NOT SYMMETRICAL. A blob deleted whose row survives
 * costs one screenshot on one old report, and the next pass takes the row anyway. A row deleted
 * whose blob survives costs storage forever. So the recoverable order is this one.
 *
 * Best-effort throughout: a failed prune must never cost someone their history list.
 */
async function prune(supabase, userId) {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const { data: expired, error: findError } = await supabase
    .from("landing_page_audits")
    .select("id, shot_paths")
    .eq("user_id", userId)
    .lt("created_at", cutoff)
    // Bounded, like every other select here. A backlog simply finishes across the next few opens.
    .limit(MAX_ROWS);

  if (findError) {
    console.warn("[landing-page/audits] prune lookup failed:", findError.message);
    return;
  }
  if (!expired?.length) return;

  await deletePageShots(expired.map((row) => row.shot_paths), { supabase });

  const { error } = await supabase
    .from("landing_page_audits")
    .delete()
    .eq("user_id", userId)
    .in("id", expired.map((row) => row.id));
  if (error) console.warn("[landing-page/audits] prune failed:", error.message);
}
