/**
 * Recommendations refresh — re-classifies gaps from current state so the
 * recommendations card can update LIVE after the user fixes something via a
 * panel (connecting Meta, uploading an audience, setting brand voice, etc.)
 * WITHOUT spinning up an LLM turn.
 *
 * Triggered by the recommendations card when the user closes a panel they
 * opened from a row. The endpoint:
 *   1. Busts cache sections a panel could have affected (meta_account,
 *      audiences, past_meta_ad_sets, products + per-product variant).
 *   2. Loads fresh context_snapshot via loadStrategistContext.
 *   3. Re-runs computeBudgetRecommendation so dynamic INFO rows
 *      (profitability_warning, pixel_maturity, off_season) stay accurate.
 *   4. Re-runs classifyGaps + buildRecommendations.
 *   5. Returns { soft, info } the card swaps in.
 *
 * Read-only contract: this does NOT mutate working_draft. The user's
 * acknowledgement / proceed decision still flows through the chat turn.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { buildBrandKit } from "@/lib/brand";
import { buildBusinessProfile } from "@/lib/ads/business";
import { loadStrategistContext } from "@/lib/ai/agents/strategist/loadContext";
import { classifyGaps } from "@/lib/ai/agents/strategist/gapClassifier";
import { buildRecommendations } from "@/lib/ai/agents/strategist/buildRecommendations";
import { computeBudgetRecommendation } from "@/lib/ai/agents/strategist/computeBudgetRecommendation";
import { computeDecisionContext } from "@/lib/ai/agents/strategist/decisionContext";

// Cache sections any of the recommendation panels (Settings → Meta connect,
// Defaults → pixel / audience, BrandKit) could materially affect. Listed
// explicitly because bustCache does exact-string deletion — no wildcard
// support, so each variant we cache must be named.
//
// `connections` is the load-bearing one for the Meta-connect bug: setup_state
// (has_meta, has_pixel, has_shopify, has_business_economics) reads from it,
// not from meta_account. Without this bust, refresh sees stale has_meta=false
// even though the user just completed OAuth — the Meta row would never drop
// from the soft list. Same trap caught us in intake-submit last round.
const REFRESH_BUST_SECTIONS = [
  "connections",
  "meta_account",
  "audiences",
  "past_meta_ad_sets",
  "calibrated",
  "products",
  "cohort",
  "counts",
  "economics",
  // business_location carries campaign_defaults (geo/pixel/audience). 60s TTL
  // self-heals, but adding it here means a DefaultsPanel edit propagates to
  // the strategist's next turn immediately instead of after the TTL window.
  "business_location",
];

async function bustCacheSections(supabase, userId, conversationId, chosenProductId) {
  const { data: conv } = await supabase
    .from("conversations")
    .select("metadata")
    .eq("id", conversationId)
    .eq("user_id", userId)
    .maybeSingle();
  const meta = conv?.metadata || {};
  const cache = { ...(meta.strategist_cache || {}) };
  let dirty = false;
  const sections = [...REFRESH_BUST_SECTIONS];
  if (chosenProductId) sections.push(`products_one_v2_${chosenProductId}`);
  for (const s of sections) {
    if (s in cache) {
      delete cache[s];
      dirty = true;
    }
  }
  if (!dirty) return;
  await supabase
    .from("conversations")
    .update({ metadata: { ...meta, strategist_cache: cache } })
    .eq("id", conversationId)
    .eq("user_id", userId);
}

export async function POST(request) {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error) return NextResponse.json({ error }, { status: 401 });

    const { conversation_id } = await request.json();
    if (!conversation_id) {
      return NextResponse.json({ error: "conversation_id required" }, { status: 400 });
    }

    const { data: conversation } = await supabase
      .from("conversations")
      .select("id, user_id, metadata")
      .eq("id", conversation_id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!conversation) {
      return NextResponse.json({ error: "conversation not found" }, { status: 404 });
    }

    // Short-circuit when the conversation's plan has moved past draft. The
    // recommendations card is a historical record once the user approves —
    // refresh is wasted work (bust 9 cache sections + reload full strategist
    // context for rows that won't change). The card still renders its last-
    // known soft/info from chat metadata; we just don't recompute.
    const { data: latestPlan } = await supabase
      .from("campaign_plans")
      .select("status")
      .eq("conversation_id", conversation_id)
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latestPlan && latestPlan.status !== "draft") {
      return NextResponse.json({ ok: true, skipped: "plan_past_draft", soft: [], info: [] });
    }

    const workingDraft = conversation.metadata?.working_draft || null;
    const chosenProductId = workingDraft?.user_inputs?.product_id_choice || null;

    await bustCacheSections(supabase, user.id, conversation_id, chosenProductId);

    // Re-load brandKit + businessProfile + strategist context against fresh DB
    // state. The chat/stream route does the same dance per turn; we mirror it
    // here so the classifier sees what the LLM would see on the next turn.
    const brandKit = await buildBrandKit(supabase, user.id);
    const businessProfile = await buildBusinessProfile(supabase, user.id, {
      brandKit,
      conversationMetadata: conversation.metadata || {},
    });

    const context = await loadStrategistContext({
      supabase,
      userId: user.id,
      conversationId: conversation_id,
      conversation,
      brandKit,
      businessProfile,
      mode: "plan",
      objective: "SALES",
      pageContext: null,
      chosenProductIdHint: chosenProductId,
    });

    const gaps = classifyGaps(workingDraft, context.context_snapshot);

    // Recompute budget cascade so dynamic INFO rows stay accurate. Skipped
    // when HARD gaps remain (no point computing CPA against a half-spec'd
    // draft) — gap classifier will surface HARD gaps as the actionable
    // items anyway, so the card stays useful even without the cascade.
    let budgetRec = null;
    let decisionContext = null;
    if (gaps.hard.length === 0 && workingDraft) {
      try {
        budgetRec = await computeBudgetRecommendation({
          workingDraft,
          contextSnapshot: context.context_snapshot,
          cache: conversation.metadata?.strategist_cache || {},
          cacheUpdates: {},
          supabase,
          userId: user.id,
        });
        if (budgetRec) {
          decisionContext = computeDecisionContext({
            workingDraft,
            contextSnapshot: context.context_snapshot,
            budgetRecommendation: budgetRec,
          });
        }
      } catch (err) {
        console.warn("[strategist/recommendations/refresh] cascade threw, returning classifier-only:", err.message);
      }
    }

    const payload = buildRecommendations({
      gaps,
      budgetRec,
      contextSnapshot: context.context_snapshot,
      decisionContext,
    });

    return NextResponse.json({
      ok: true,
      // payload is null when nothing remains to surface — return empty
      // arrays so the client can always replace its local state safely.
      soft: payload?.soft || [],
      info: payload?.info || [],
    });
  } catch (err) {
    console.error("[strategist/recommendations/refresh] failed:", err);
    return NextResponse.json({ error: err.message || "refresh_failed" }, { status: 500 });
  }
}
