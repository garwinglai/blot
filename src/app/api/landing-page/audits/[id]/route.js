/**
 * GET    /api/landing-page/audits/:id — one full page read.
 * DELETE /api/landing-page/audits/:id — drop it from the history.
 *
 * The list route carries only enough for the dropdown; the report itself (prose, findings, speed)
 * loads here when the owner opens one. RLS scopes both to the caller, and the explicit user_id
 * match is the belt to its braces — a missing policy would otherwise be invisible until it wasn't.
 *
 * `previous` rides along with the detail: the last read of the SAME url before this one. That is
 * what lets the report say "was 7.2s, now 2.1s, that is your fix landing", which is the moment a
 * page audit stops being a critique and starts being worth re-running.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { deletePageShots } from "@/services/analysis/onDemand/pageShots";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_request, { params }) {
  const { id } = await params;
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!UUID_RE.test(id || "")) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { data, error } = await supabase
    .from("landing_page_audits")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("[landing-page/audits/:id] load failed:", error.message);
    return NextResponse.json({ error: "Couldn't load that analysis." }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // The read of this same page immediately before this one. Null on a first look.
  const { data: prior } = await supabase
    .from("landing_page_audits")
    .select("id, verdict, speed, content_hash, findings, created_at")
    .eq("user_id", user.id)
    .eq("url", data.url)
    .lt("created_at", data.created_at)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return NextResponse.json({ audit: data, previous: prior || null });
}

export async function DELETE(_request, { params }) {
  const { id } = await params;
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!UUID_RE.test(id || "")) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // ⚠️ THE PICTURES GO FIRST, AND THE PATHS HAVE TO BE READ BEFORE THE ROW IS GONE. Nothing else
  // walks the page-shots bucket, so a blob whose row was deleted is an orphan nothing can ever find
  // — while a blob deleted whose row survives costs one screenshot on one report. Recoverable order.
  const { data: existing } = await supabase
    .from("landing_page_audits")
    .select("shot_paths")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (existing?.shot_paths) await deletePageShots([existing.shot_paths], { supabase });

  const { error } = await supabase
    .from("landing_page_audits")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) {
    console.error("[landing-page/audits/:id] delete failed:", error.message);
    return NextResponse.json({ error: "Couldn't delete that analysis." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
