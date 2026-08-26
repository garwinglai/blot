/**
 * POST /api/campaigns/[id]/report
 *
 * On-demand campaign analysis. [id] is the meta_campaign_id. Runs the analyzer
 * (analyzeCampaign) and returns the verdict + report ids. Backs the Report tab's
 * "Reanalyze" button; the chat tool calls the service directly. Writes into
 * campaign_health_scores + diagnosis_results + lifecycle_actions so the Report tab
 * + chat continuity read it back.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";
import { createAdminClient } from "@/services/database/admin";
import { analyzeCampaign } from "@/services/analysis/onDemand/analyzeCampaign";
import { isSyntheticCampaignId, syntheticEnabled } from "@/services/analysis/onDemand/__fixtures__/syntheticCampaign";
import { outOfCreditsResponse, freeAnalysisBlocked } from "@/lib/billing/creditGate";
import { checkAnalysisCooldown } from "@/services/analysis/analysisCooldown";

export async function POST(request, { params }) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: metaCampaignId } = await params;
  if (!metaCampaignId) {
    return NextResponse.json({ error: "Missing campaign id" }, { status: 400 });
  }

  // Free accounts get ONE analysis run (lifetime). Checked BEFORE the credit gate
  // so a free user who already used their run sees the subscribe prompt, not the
  // out-of-credits modal. Subscribers fall straight through to the credit gate.
  const freeGate = await freeAnalysisBlocked(user.id, supabase);
  if (freeGate) return freeGate;

  // Analysis is a paid LLM turn — gate before touching Meta or the stream so a
  // user with no credits gets the 402 (and the modal) instantly, no wasted run.
  const gate = await outOfCreditsResponse(user.id, supabase);
  if (gate) return gate;

  // Reanalyze cooldown — LAST of the gates, because the two above are permanent blocks
  // (subscribe / top up) and this one is only "not yet". Lifts the moment the owner
  // executes a move, so acting on a recommendation never leaves them waiting.
  const cooldown = await checkAnalysisCooldown({ client: supabase, userId: user.id, metaCampaignId });
  if (cooldown.blocked) {
    return NextResponse.json(
      {
        error: "cooldown",
        seconds_left: cooldown.secondsLeft,
        minutes_left: Math.ceil(cooldown.secondsLeft / 60),
        last_analyzed_at: cooldown.lastAnalyzedAt,
      },
      { status: 429 },
    );
  }

  // The browser's IANA timezone, so the analyzer renders dates in the owner's zone (not server UTC).
  const { timeZone = null } = await request.json().catch(() => ({}));

  // Synthetic dev/test campaign analyzes off the fixture, so it needs no Meta connection.
  const synthetic = isSyntheticCampaignId(metaCampaignId) && syntheticEnabled();
  let accessToken = null;
  if (!synthetic) {
    const { integration, error: metaErr } = await getMetaIntegration();
    if (metaErr || !integration) {
      return NextResponse.json({ error: metaErr || "Meta not connected" }, { status: 502 });
    }
    accessToken = integration.access_token;
  }

  // Stream the analysis as newline-delimited JSON events: `context` (the visuals the
  // UI anchors insights to), repeated `analysis` (the verdict + insights filling in as
  // Blot writes), then `done`. The pipeline still persists to the health tables, so
  // the Report tab reads the same view back on a later load.
  const adminClient = createAdminClient();
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      try {
        const result = await analyzeCampaign({
          adminClient,
          userId: user.id,
          accessToken,
          metaCampaignId,
          onEvent: send,
          timeZone,
          // ⚠️ THIS IS THE "DID MY FIX WORK" SIGNAL. A campaign analysed before and
          // being analysed again is someone checking on a change they made, and the
          // commonest change a report provokes is fixing a slow landing page. Serving
          // them the stored reading there would say their work did nothing, so a
          // re-check re-measures for real. The cron never sets this; only this route,
          // which is the only door a person clicks.
          isRecheck: !!cooldown.lastAnalyzedAt,
        });
        // result.ok === false carries a user-facing message (e.g. no data yet).
        send({ type: "done", ok: result.ok, status: result.status, error: result.error || null });
      } catch (err) {
        console.error("[campaigns/report] failed:", err);
        send({ type: "error", error: err.message || "Analysis failed" });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache, no-transform" },
  });
}
