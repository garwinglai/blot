/**
 * GET    /api/research/runs/:id — one full research report.
 * DELETE /api/research/runs/:id — drop it, pictures included.
 *
 * The list route carries only enough to draw the history control; the report
 * itself (brands, their ads, the charts' numbers, the read and the winners)
 * loads here when the owner opens one. RLS scopes both to the caller, and the
 * explicit user_id match is the belt to its braces — a missing policy would
 * otherwise be invisible until it wasn't.
 *
 * `previous` rides along: the last run on the SAME subject before this one. It
 * is what will let a December report open with "since October they killed the
 * price angle", which is the moment research stops being a snapshot and starts
 * being worth re-running. Nothing reads it yet; it is carried now because the
 * query belongs beside the one that loads the report, not bolted on later.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { loadResearchRun, removeRunThumbnails } from "@/services/research/researchRunStore";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_request, { params }) {
  const { id } = await params;
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!UUID_RE.test(id || "")) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { data, error } = await supabase
    .from("competitor_research_runs")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("[research/runs/:id] load failed:", error.message);
    return NextResponse.json({ error: "Couldn't load that research." }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // ⚠️ REBUILT FROM ROWS. The jsonb columns are still written as a rollback lane
  // and still hold only the displayed five, so serving `data` directly would
  // keep the old undercount alive on the surface that shows the charts.
  const run = await loadResearchRun(supabase, user.id, data);
  if (!run) return NextResponse.json({ error: "Couldn't load that research." }, { status: 500 });

  const { data: prior } = await supabase
    .from("competitor_research_runs")
    .select("id, subject, brand_count, ad_count, created_at")
    .eq("user_id", user.id)
    .eq("subject_key", data.subject_key)
    .lt("created_at", data.created_at)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return NextResponse.json({ run, previous: prior || null });
}

export async function DELETE(_request, { params }) {
  const { id } = await params;
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!UUID_RE.test(id || "")) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // ⚠️ READ THE PATHS BEFORE DROPPING THE ROW. Nothing else walks the bucket, so
  // a poster whose row went first is an orphan forever. Same order the prune uses.
  const { data: row } = await supabase
    .from("competitor_research_runs")
    .select("brands")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await removeRunThumbnails(supabase, id, row.brands);

  // Terms, brands, ads and findings reference the run `on delete cascade`, so
  // this one statement takes all of them.
  const { error } = await supabase
    .from("competitor_research_runs")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) {
    console.error("[research/runs/:id] delete failed:", error.message);
    return NextResponse.json({ error: "Couldn't delete that research." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
