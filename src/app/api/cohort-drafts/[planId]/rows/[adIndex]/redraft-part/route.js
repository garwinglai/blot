/**
 * POST /api/cohort-drafts/:planId/rows/:adIndex/redraft-part
 *   Body: { part: "headline" | "primary_text" | "cta" | "description" | "media" }
 *
 * Re-run ONE part of a redraft proposal. Behind the small circular redraft
 * button on each row of the approval card: the user likes three of the four
 * suggestions and wants another swing at the fourth, without throwing away the
 * three or burning a whole chat turn.
 *
 * COPY ONLY, in practice. The card's picture rows no longer come here — a blind
 * re-roll of an image usually lands in the same place for the same money, so
 * that button asks in chat instead, where Blot can look at the picture and find
 * out what the user wants different first (see redrawPrompt.js).
 * `part: "media"` still works and is still metered, but nothing in the UI
 * sends it.
 *
 * Writes NOTHING to the ad — same contract as the tool that built the card. It
 * returns one `change` in the card's own shape and the card swaps that row in
 * place. Approving is still the only thing that touches the ad.
 *
 * Returns { change }. A redraft that lands on the same line the ad already has
 * comes back flagged `unchanged` rather than as an error or a null — the row
 * stays on the card so the user can take another swing at it.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { outOfCreditsResponse } from "@/lib/billing/creditGate";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { regenerateFields } from "@/lib/ai/agents/blot/creativePhase/generation/regenerateFields";
import { regenerateAdMedia } from "@/lib/ai/agents/blot/creativePhase/generation/regenerateAdMedia";
import {
  COPY_FIELDS,
  buildCopyChange,
  buildMediaChange,
} from "@/lib/ai/agents/blot/creativePhase/generation/buildRegenerationChanges";

export const runtime = "nodejs";
export const maxDuration = 300;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request, { params }) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { planId, adIndex: adIndexParam } = await params;
  if (!planId || !UUID_PATTERN.test(planId)) {
    return NextResponse.json({ error: "Invalid plan id" }, { status: 400 });
  }
  const adIndex = Number(adIndexParam);
  if (!Number.isInteger(adIndex) || adIndex < 0) {
    return NextResponse.json({ error: "Invalid ad index" }, { status: 400 });
  }

  const body = await request.json().catch(() => ({}));
  const part = body?.part;
  const isMedia = part === "media";
  if (!isMedia && !COPY_FIELDS.includes(part)) {
    return NextResponse.json(
      { error: `part must be "media" or one of: ${COPY_FIELDS.join(", ")}` },
      { status: 400 },
    );
  }

  const gate = await outOfCreditsResponse(user.id, supabase);
  if (gate) return gate;

  try {
    const { data: draft, error: loadErr } = await supabase
      .from("creative_cohort_drafts")
      .select("creatives")
      .eq("plan_id", planId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (loadErr) {
      console.error("[redraft-part load]", loadErr.message);
      return NextResponse.json({ error: loadErr.message }, { status: 500 });
    }
    if (!draft) return NextResponse.json({ error: "Draft not found" }, { status: 404 });

    const creatives = draft.creatives || [];
    const box = creatives.find((c) => c?.ad_index === adIndex);
    if (!box) {
      return NextResponse.json(
        { error: `No creative with ad_index=${adIndex} in this draft` },
        { status: 404 },
      );
    }

    const { data: plan } = await supabase
      .from("campaign_plans")
      .select("*")
      .eq("id", planId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!plan) return NextResponse.json({ error: "Plan not found" }, { status: 404 });

    console.log("[redraft-part] start", { planId, adIndex, part });

    // One meter for the whole redraft: this route sits outside any chat-turn
    // usage scope, so without it the LLM calls inside would run unbilled.
    const change = await runWithUsageMeter(
      { userId: user.id, supabase, action: "creative" },
      async () => {
        if (isMedia) {
          const result = await regenerateAdMedia({
            supabase, userId: user.id, planId, plan, box,
          });
          if (result.error) throw new RedraftError(result.message || "Couldn't redraw that ad.");
          return buildMediaChange(supabase, user.id, box, result);
        }
        const { values } = await regenerateFields({
          supabase,
          userId: user.id,
          plan,
          creative: box,
          fields: [part],
          // Differentiation context: the other ads on this angle, so the rewrite
          // opens differently instead of restating them.
          priorAdsInAngle: creatives.filter(
            (c) =>
              c.ad_index !== adIndex
              && c.angle?.label
              && box.angle?.label
              && c.angle.label === box.angle.label,
          ),
        });
        return buildCopyChange(box, part, values?.[part]);
      },
    );

    if (!change) {
      // Only reachable when the media generator produced no asset at all —
      // buildCopyChange always returns a row.
      return NextResponse.json({ error: "Nothing came back. Try again." }, { status: 502 });
    }
    return NextResponse.json({ change });
  } catch (err) {
    const isExpected = err instanceof RedraftError;
    if (!isExpected) console.error("[redraft-part] error:", err);
    return NextResponse.json(
      { error: err?.message || "Couldn't redraft that part." },
      { status: isExpected ? 502 : 500 },
    );
  }
}

/** A generation that failed for a reason the user should read verbatim. */
class RedraftError extends Error {}
