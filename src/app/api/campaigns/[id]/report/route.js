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
import { spendGate } from "@/lib/billing/creditGate";
import { checkAnalysisCooldown } from "@/services/analysis/analysisCooldown";

/**
 * ⚠️ THIS ROUTE DECLARED NO LIMIT, so it ran on the platform default while one analysis measured
 * 289s on 2026-10-28 (two page reads, then Opus): a slow model day past the default killed the run
 * mid-stream with nothing saved. The scheduled agent's route already runs at 800s on fluid compute
 * (run-campaign-schedules), where waiting on the model and the page reads is not billed as CPU, so
 * the ceiling costs nothing until a run actually needs it.
 */
export const maxDuration = 800;

export async function POST(request, { params }) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: metaCampaignId } = await params;
  if (!metaCampaignId) {
    return NextResponse.json({ error: "Missing campaign id" }, { status: 400 });
  }

  // Analysis is a paid LLM turn — gate before touching Meta or the stream so a
  // user with no credits gets the 402 (and the modal) instantly, no wasted run.
  const gate = await spendGate(user, supabase);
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
  // refreshPages: the owner said they changed their website since the last read (the confirm
  // before Reanalyze), so the landing pages are read fresh instead of reused.
  const { timeZone = null, refreshPages = false } = await request.json().catch(() => ({}));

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
          refreshPages: refreshPages === true,
          // ⚠️ A re-check re-measures for real. Analysing a campaign again usually
          // means checking a change the owner made (often a slow landing page), and
          // the stored reading would say their work did nothing. Only this route sets
          // it, the cron never does.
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
