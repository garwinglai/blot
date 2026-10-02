/**
 * What Blot knows about the business (business_facts), for the brand kit.
 *
 * GET  → { status, facts }. status is reading | ready | failed | null (never read).
 * POST { read: true }        → starts the deep read of their site after the response.
 * POST { kind, text }        → adds a fact the owner typed.
 */
import { NextResponse, after } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import { loadBusinessFacts, addBusinessFacts } from "@/services/brand/businessFacts";
import { readFactsForUser, readIsLive } from "@/services/brand/readBusinessFacts";
import { FACT_KINDS } from "@/lib/ai/agents/brand/extractBusinessFacts";

export const maxDuration = 300;

async function profileFor(supabase, userId) {
  const { data } = await supabase.from("business_profiles")
    .select("id, source_url, facts_status, facts_read_at").eq("user_id", userId).maybeSingle();
  return data || null;
}

export async function GET() {
  const { user, supabase } = await getAuthUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const profile = await profileFor(supabase, user.id);
  if (!profile) return NextResponse.json({ status: null, facts: [] });
  const status = profile.facts_status === "reading" && !readIsLive(profile) ? "failed" : profile.facts_status;
  const facts = await loadBusinessFacts(supabase, { businessId: profile.id });
  return NextResponse.json({ status, has_site: Boolean(profile.source_url), facts });
}

export async function POST(request) {
  const { user, supabase } = await getAuthUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const profile = await profileFor(supabase, user.id);
  if (!profile) return NextResponse.json({ error: "No business yet" }, { status: 400 });

  if (body.read) {
    if (readIsLive(profile)) return NextResponse.json({ status: "reading" });
    // Runs after the response, so the brand kit shows "still reading" while it works.
    after(() => readFactsForUser(createAdminClient(), user.id));
    return NextResponse.json({ status: "reading" });
  }

  const text = typeof body.text === "string" ? body.text.trim().slice(0, 400) : "";
  if (!text || !FACT_KINDS.includes(body.kind)) return NextResponse.json({ error: "A fact needs a kind and text" }, { status: 400 });
  await addBusinessFacts(supabase, { userId: user.id, businessId: profile.id, facts: [{ kind: body.kind, text }], source: "owner" });
  return NextResponse.json({ facts: await loadBusinessFacts(supabase, { businessId: profile.id }) });
}
