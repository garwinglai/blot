/**
 * POST /api/cohort-drafts/:planId/run-generation
 *
 * Runs a pending creative build, inside a real request that stays open until the
 * work is done. That is the whole point: Vercel keeps a function alive while a
 * response is pending, so the build has an owner and a guaranteed execution
 * window. The detached promise this replaces had neither — it died the moment
 * its chat response ended, leaving the draft on `generating` forever.
 *
 * The browser calls this whenever it sees a draft in `generating` with nobody
 * building it, including on a fresh page load. So a build orphaned by a closed
 * laptop or a dropped connection resumes the moment the owner looks at it again,
 * and the cron covers the case where they never do.
 *
 * Safe to call repeatedly and concurrently. The lease decides who actually
 * builds; everyone else gets `held` and does nothing. `incomplete: true` means
 * more work remains and the caller should call again — that is how a cohort too
 * big for one invocation finishes without a background job.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { runGeneration } from "@/lib/ai/agents/blot/creativePhase/generation/runGeneration";
import { outOfCreditsResponse } from "@/lib/billing/creditGate";

export const runtime = "nodejs";
export const maxDuration = 300;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(_request, { params }) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { planId } = await params;
  if (!planId || !UUID_PATTERN.test(planId)) {
    return NextResponse.json({ error: "Invalid plan id" }, { status: 400 });
  }

  const { data: plan } = await supabase
    .from("campaign_plans")
    .select("id")
    .eq("id", planId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!plan) return NextResponse.json({ error: "Plan not found" }, { status: 404 });

  // Fail fast at zero credits rather than starting a build every box will
  // refuse. Matches build-ad-set-creatives, and gives the client the billing
  // payload it already knows how to surface.
  const gate = await outOfCreditsResponse(user.id, supabase);
  if (gate) return gate;

  try {
    const result = await runGeneration({ supabase, userId: user.id, planId });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("[run-generation] failed", { plan_id: planId, error: err?.message });
    // The lease is released in runGeneration's finally, so a thrown run doesn't
    // wedge the draft — the next call takes it cleanly.
    return NextResponse.json({ error: err?.message || "generation_failed" }, { status: 500 });
  }
}
