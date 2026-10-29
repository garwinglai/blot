/**
 * POST /api/plans/:id/push — Push approved plan to Meta.
 *
 * Pre-launch validation, then creates campaign + ad sets + creatives + ads
 * on Meta via the Marketing API. Stores Meta IDs back in our DB.
 */

import { NextResponse } from "next/server";
import { loadDraftRow } from "@/lib/ads/cohortDraft/draftStore";
import { getAuthUser } from "@/lib/utils/withAuth";
import { spendGate } from "@/lib/billing/creditGate";
import { appendAuditEntry, buildStrategicSnapshot } from "@/lib/ads/business/planAudit";
import { runPreLaunchChecks } from "@/lib/ads/business/preLaunchChecks";
import { checkFundingSource, checkDestination } from "@/services/meta/checks";
import { humanizeMetaError } from "@/services/meta/humanizeMetaError";
import { resolveInstagramIdentity } from "@/lib/ads/business/instagramIdentity";
import { fetchOrCreatePageBackedInstagramAccount } from "@/services/meta/instagram/pageBackedInstagram";
import { resolvePageAccessToken } from "@/services/meta/pages";
import { pushPlanToMeta } from "@/services/meta/campaigns/push";
import { ensureMetaImageHashes } from "@/services/meta/ads/ensureImageHash";
import { ensureLeadFormsForPush } from "@/lib/ads/leadForm/ensureLeadFormsForPush";
import { archiveCampaign } from "@/services/meta/campaigns/write";
import { createPushLogger } from "@/services/meta/campaigns/pushLogger";
import { buildAnglesFromExperiments } from "@/lib/ads/plan/v5/buildAnglesFromExperiments";
import { getPlanAdAccountId, getPlanInstagramMode } from "@/lib/ads/plan/planAccessors";
import { loadPushCreatives } from "@/lib/ads/cohortDraft/loadPushCreatives";
import { recordLaunchedAds } from "@/services/metaAds/recordLaunchedAds";
import { generateAngleTestFraming } from "@/lib/ai/agents/strategist/generateAngleTestFraming";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { meterForLLM } from "@/lib/billing/credits";
import { rowsForUser } from "@/lib/ads/pixel/pixelIntegrationRows";
import { accountRowFor } from "@/lib/ads/meta/defaultAdAccount";
import { adsNeedingAiLabel, assetIdsForGeneratedAd } from "@/lib/ads/creative/aiLabelAds";

/**
 * How long a `pushing` claim can stand before a retry is allowed to take it.
 *
 * Comfortably past the 5-minute max function duration, so it can only ever free a
 * claim whose request is definitively gone — never one still creating campaigns.
 */
const STALE_CLAIM_MS = 6 * 60 * 1000;

/**
 * Which just-launched ads need Meta's "includes media created or edited with AI"
 * box ticked, by the name Ads Manager shows.
 *
 * ⚠️ Meta exposes no Marketing API field for that box, so the push cannot set it
 * and this is the whole of what Blot can do: name the ads. See
 * lib/ads/creative/aiMediaDisclosure.js for the probe that established that.
 *
 * Best-effort — a failed asset read must never fail a push that already landed.
 */
async function resolveAiLabelAds(supabase, userId, campaignResults, generatedAds) {
  try {
    const createdAds = (campaignResults || []).flatMap((r) => r.createdAds || []);
    if (!createdAds.length) return { ads: [], total: 0 };

    const generatedAdsById = Object.fromEntries((generatedAds || []).map((a) => [a.id, a]));
    const assetIds = [...new Set((generatedAds || []).flatMap(assetIdsForGeneratedAd))];
    const { data: assets } = assetIds.length
      ? await supabase.from("assets").select("id, generation_prompt")
          .eq("user_id", userId).in("id", assetIds)
      : { data: [] };

    return adsNeedingAiLabel({
      createdAds,
      generatedAdsById,
      assetsById: Object.fromEntries((assets || []).map((a) => [a.id, a])),
    });
  } catch (err) {
    console.warn("[plans/push] ai label resolve failed:", err.message);
    return { ads: [], total: 0 };
  }
}

// Map an internal push-pipeline log step to a client-facing checklist stage.
// Returns null for steps the UI doesn't surface as a stage transition.
function stageEventFor(step, line) {
  switch (step) {
    case "campaign_create_start": return { key: "campaign", state: "active" };
    case "campaign_created": return { key: "campaign", state: "done" };
    case "adset_create_start": return { key: "adsets", state: "active" };
    case "adset_created": return { key: "adsets", state: "active" };
    case "creatives_start": return { key: "creatives", state: "active" };
    case "creatives_done": return { key: "creatives", state: "done" };
    case "creatives_failed":
      return {
        key: "creatives", state: "held",
        note: line?.type === "app_in_dev_mode"
          ? "Held until your Meta app is approved"
          : "Some creatives could not be added",
      };
    default: return null;
  }
}

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const confirmed = !!body?.confirmed;
    // The owner's zone, for the launch date in each ad's name. Absent → the server's.
    const timeZone = typeof body?.timeZone === "string" ? body.timeZone : null;

    const { id } = await params;
    const { data: plan, error: fetchErr } = await supabase
      .from("campaign_plans")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchErr || !plan) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    const { runId, log } = createPushLogger({ planId: id });
    log("plan_loaded", {
      status: plan.status, confirmed,
      planVersion: plan.plan_data?.plan_version || null,
      objective: plan.plan_data?.objective || null,
    });
    // The plan is a single live panel that goes draft → pushed. Push reads the
    // CURRENT drafts itself (below), no separate
    // "approve creatives" step needed. The only status that blocks is the
    // terminal "pushed" (already live — don't double-push). Legacy "approved"
    // / "creatives_approved" plans push fine too.
    if (plan.status === "pushed") {
      return NextResponse.json(
        { error: "This plan is already live on Meta." },
        { status: 400 }
      );
    }

    // Pushing runs generateAngleTestFraming (an LLM pass), so it needs the spend
    // gate. This is now the ONLY gate: the one-launch-for-life free cap is gone,
    // because it counted imported campaigns and so pre-blocked every owner who
    // connected an ad account they were already running. See creditGate.js.
    const gate = await spendGate(user, supabase);
    if (gate) return gate;

    // ── Meta credentials ──
    // Embedded signup writes one row per granted ad account, so a multi-account
    // user has several active rows. The account pinned to THIS plan (saved when
    // Blot built it, or changed in the Review account picker), then the owner's
    // default. ⚠️ The SAME rule launch-checks uses, so the account the review
    // named is the account this launches on. Never .single() over the raw set.
    const { data: integrationRows } = await rowsForUser(supabase, user.id, "access_token, ad_account_id, metadata");
    const integration = accountRowFor(integrationRows, getPlanAdAccountId(plan.plan_data));

    if (!integration?.access_token || !integration?.ad_account_id) {
      log("blocked_no_meta_account", {});
      return NextResponse.json(
        { error: "Meta account not connected. Connect your ad account in Settings." },
        { status: 422 }
      );
    }

    const { access_token: accessToken, ad_account_id: adAccountId } = integration;
    log("meta_creds_resolved", { adAccountId, hasToken: !!accessToken });

    // ── Instagram identity ── (which IG account the ads run under)
    // Load the research "instagram" integration so a connected IG linked to the
    // ads Page counts as the identity too. resolveInstagramIdentity ranks the
    // sources; status drives the pre-launch warning below.
    // A plan can pin its own Page (Identity picker) — that overrides the
    // account's connected Page. The linked Instagram re-resolves from whichever
    // Page wins (resolveInstagramIdentity below keys off adsPageId).
    const adsPageId = plan.plan_data?.identity?.page_id || integration.metadata?.page_id || null;
    const { data: instagramIntegration } = await supabase
      .from("user_integrations")
      .select("metadata")
      .eq("user_id", user.id)
      .eq("platform", "instagram")
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();
    const igIdentity = resolveInstagramIdentity({
      metaMetadata: integration.metadata,
      instagramIntegration,
      pageId: adsPageId,
    });
    log("instagram_identity", { status: igIdentity.status, source: igIdentity.source });

    // ── Pre-launch checks ──
    // The plan pins the pixel it was approved with; checks verify THAT pixel
    // and block if it's gone — they never substitute a different one.
    // storedPixelId is the legacy fallback for plans written before pinning.
    const checks = await runPreLaunchChecks(plan.plan_data, {
      accessToken, adAccountId, igIdentity,
      storedPixelId: integration.metadata?.pixel_id || null,
      // The SAME Page push will use, so the review's ad-set setup check resolves
      // exactly what the launch would. A different Page here would move the
      // review-versus-launch disagreement rather than end it.
      pageId: adsPageId,
    });
    log("prelaunch_checks", {
      pass: checks.pass, blockers: checks.blockers?.length || 0,
      warnings: checks.warnings?.length || 0,
      pixelId: checks.pixelResolution?.pixel?.id || null,
    });
    if (!checks.pass) {
      return NextResponse.json({
        success: false, blocked: true,
        blockers: checks.blockers, warnings: checks.warnings,
      }, { status: 422 });
    }

    // ── Every ad Meta sends to a page has a link ──
    // The same gate the Review step shows. A stale client or a direct call would otherwise reach
    // Meta with a link-less sales ad and fail mid-create; nothing stands in for a missing link.
    const linkCohort = await loadDraftRow(supabase, user.id, id);
    const destination = checkDestination({ planData: plan.plan_data, creatives: linkCohort?.creatives || [] });
    if (!destination.ok) {
      log("blocked_destination", { missing: destination.meta?.missing_ad_indexes || [] });
      return NextResponse.json({
        success: false, blocked: true,
        blockers: [{ type: "destination", title: destination.title, reason: destination.detail, steps: [] }],
        warnings: checks.warnings || [],
      }, { status: 422 });
    }

    // ── Funding-source gate (server-side enforcement) ──
    // The launch-checks panel checks this too, but that's advisory — a stale client
    // or a direct API call would otherwise reach the Meta push with a disabled
    // account or no payment method and fail mid-create with a raw error. A hard
    // block here can't be confirmed away, and gives the precise, actionable reason.
    const funding = await checkFundingSource({
      integration: { ad_account_id: adAccountId, access_token: accessToken },
    });
    if (!funding.ok) {
      log("blocked_funding", { detail: funding.detail });
      return NextResponse.json({
        success: false, blocked: true,
        blockers: [{
          type: "funding_source",
          title: funding.title,
          reason: funding.detail,
          steps: funding.cta?.href ? [`Add or fix your payment method in Meta Billing: ${funding.cta.href}`] : [],
        }],
        warnings: checks.warnings || [],
      }, { status: 422 });
    }
    // Soft-warn path: warnings exist (e.g. pixel never fired) but no hard
    // blockers. Require explicit user confirm so the warning is visible
    // before money is spent. Second click sends `confirmed: true`.
    if (checks.warnings.length > 0 && !confirmed) {
      log("requires_confirm", { warnings: checks.warnings.length });
      return NextResponse.json({
        success: false, requires_confirm: true,
        warnings: checks.warnings,
      });
    }

    // Past the confirm gate: lock in the IG identity. Use the real account when
    // we have one; otherwise (user chose to launch anyway) create/reuse a
    // Page-Backed Instagram account so IG ads run under the Facebook Page.
    //
    // ⚠️ THE PAGE'S OWN TOKEN, NOT WHICHEVER ONE WE STORED. A page-backed
    // account is created ON the Page, so the call needs a token that acts as
    // THIS Page — and a campaign can pin a Page that is not the account's. The
    // stored token was handed over raw, so a pinned Page produced no token, no
    // page-backed account, and an ad with no Instagram identity at all: that is
    // what drops per-placement crops, since their rules name Instagram
    // positions and Meta refuses those without an identity (subcode 1772103).
    //
    // The owner can choose to run Instagram under the Facebook Page instead of
    // the linked account — Meta's own "use Facebook Page" option. Declining the
    // real account here is what sends us into the page-backed branch below,
    // which is exactly how Meta serves that choice.
    const instagramMode = getPlanInstagramMode(plan.plan_data);
    let instagramUserId = instagramMode === "page" ? null : igIdentity.identityId;
    if (!instagramUserId) {
      const pageToken = await resolvePageAccessToken(accessToken, adsPageId, {
        storedPageToken: integration.metadata?.page_access_token || null,
        storedPageId: integration.metadata?.page_id || null,
      });
      const pbia = await fetchOrCreatePageBackedInstagramAccount({
        pageAccessToken: pageToken,
        pageId: adsPageId,
      });
      instagramUserId = pbia.id;
      log("pbia_resolved", { id: pbia.id || null, created: pbia.created, hadPageToken: !!pageToken });
    }

    // ── The ads to launch, from the CURRENT drafts ──
    // Read fresh so we always push what the owner last edited. Nothing is saved here:
    // what each ad became on Meta is recorded once Meta confirms it (recordLaunchedAds).
    // Spends no Fal credits (the pictures were made in chat and the drafts point at them).
    const prepared = await loadPushCreatives({ supabase, userId: user.id, planId: id });
    if (!prepared.ok) {
      log("blocked_creatives", { httpStatus: prepared.httpStatus });
      return NextResponse.json(
        { error: prepared.error, ...(prepared.incomplete_ad_indices ? { incomplete_ad_indices: prepared.incomplete_ad_indices } : {}) },
        { status: prepared.httpStatus }
      );
    }
    const { experiments, generatedAds } = prepared;
    log("creatives_loaded", { experiments: experiments.length, generatedAds: generatedAds.length });

    // ── v5 angle backfill + per-angle test-framing hypothesis ──
    // Push is the single commit point, so it owns this step. Freeze the selected
    // angles into plan_data.test_structure and generate a one-sentence
    // test-framing hypothesis per angle so future Blot reading the plan can
    // interpret results in the user's intended terms. The LLM call is
    // NON-FATAL — if it fails, buildAnglesFromExperiments still attributes the
    // angles deterministically; we never block the launch on it.
    if (plan.plan_data?.plan_version === "5.0" && plan.plan_data?.test_structure) {
      let hypothesisByAngle = null;
      try {
        // Metered: push is not inside a chat turn, so nothing else establishes a
        // usage scope for this call.
        hypothesisByAngle = await runWithUsageMeter(
          meterForLLM({ userId: user.id, supabase }, "push"),
          () => generateAngleTestFraming({
            creatives: prepared.creatives,
            experiments,
            planData: plan.plan_data,
          }),
        );
      } catch (framingErr) {
        console.warn("[plans/push:test-framing] non-fatal:", framingErr?.message);
      }
      const backfilled = buildAnglesFromExperiments({
        planData: plan.plan_data,
        experiments,
        generatedAds,
        hypothesisByAngle,
      });
      const { error: backfillErr } = await supabase
        .from("campaign_plans")
        .update({ plan_data: backfilled })
        .eq("id", id)
        .eq("user_id", user.id);
      if (backfillErr) {
        return NextResponse.json(
          { error: `v5 angle backfill failed: ${backfillErr.message}` },
          { status: 500 }
        );
      }
      plan.plan_data = backfilled;
    }

    // ── Business profile for special_ad_categories ──
    const { data: businessProfile } = await supabase
      .from("business_profiles")
      .select("industry")
      .eq("user_id", user.id)
      .order("last_scraped_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();

    // ── Push to Meta (Phase 4B: multi-campaign) ──
    const pixelId = checks.pixelResolution?.pixel?.id || null;
    const campaignName = plan.plan_data.campaign_name || "Campaign";

    // brandKit shape for push: { industry, sub_niche }. sub_niche comes from
    // the plan itself (set at intake for the 5 ambiguous industries) so a
    // single business can run a HOUSING listing campaign AND a CREDIT
    // mortgage-partner campaign from the same brand kit.
    const brandKitForPush = {
      industry: businessProfile?.industry || null,
      sub_niche: plan.plan_data.sub_niche || null,
    };

    // Defensive past-customer exclusion. The strategist SHOULD wire the
    // customer-list audience into ad_set targeting.excluded_custom_audiences
    // when generating the plan; this is the safety net for plans that were
    // generated before exclusion-wiring shipped or where the LLM forgot.
    // We resolve the user's customer_list_choice (a customer_lists row id)
    // to the past_customers_audience_id Meta needs.
    let defensiveExclusionAudienceId = null;
    if (plan.conversation_id) {
      try {
        const { data: conv } = await supabase
          .from("conversations").select("metadata")
          .eq("id", plan.conversation_id).eq("user_id", user.id).maybeSingle();
        const choice = conv?.metadata?.working_draft?.user_inputs?.customer_list_choice;
        if (choice && choice !== "cold_prospecting") {
          const { data: list } = await supabase
            .from("customer_lists")
            .select("past_customers_audience_id")
            .eq("id", choice).eq("user_id", user.id).maybeSingle();
          defensiveExclusionAudienceId = list?.past_customers_audience_id || null;
        }
      } catch (resolveErr) {
        console.warn("[plans/push] defensive exclusion resolution failed:", resolveErr.message);
      }
    }

    // ── Release a dead claim before claiming ──
    //
    // ⚠️ THE CLAIM CAN OUTLIVE THE PUSH THAT TOOK IT. It is released in the
    // stream's catch, which runs only if this handler is still alive — and the
    // runtime is free to kill it the moment the client disconnects. A closed tab,
    // a dropped connection, or a dev-server reload mid-push therefore leaves the
    // plan stuck on `pushing`, and every retry 409s forever with "already
    // launching". Reported 2026-09-21 after a cancelled launch could not be
    // relaunched.
    //
    // Max function duration is 5 minutes, so a claim older than STALE_CLAIM_MS
    // belongs to a request that cannot still be running. Releasing it is its own
    // conditional UPDATE, so two racing retries can both run this harmlessly and
    // exactly one still wins the claim below.
    //
    // ⚠️ A STALE CLAIM CAN BELONG TO A LAUNCH THAT LANDED. When the push created the ads but
    // its last plan save failed, the plan is left on `pushing` with ads live on Meta, and
    // releasing it to `draft` would let the next click launch a second campaign. meta_ads is
    // written before that save, so ads recorded there mean the launch happened: settle it as
    // `pushed` instead, and the claim below then refuses.
    if (plan.status === "pushing") {
      const staleBefore = new Date(Date.now() - STALE_CLAIM_MS).toISOString();
      const { count: launchedAds } = await supabase
        .from("meta_ads").select("id", { count: "exact", head: true })
        .eq("user_id", user.id).eq("plan_id", id);
      const settleTo = launchedAds > 0 ? "pushed" : "draft";
      const { data: released } = await supabase
        .from("campaign_plans")
        .update({ status: settleTo })
        .eq("id", id)
        .eq("user_id", user.id)
        .eq("status", "pushing")
        .lt("updated_at", staleBefore)
        .select("id");
      if (released?.length) log("stale_claim_released", { staleBefore, settledTo: settleTo, launchedAds });
      if (released?.length && settleTo === "pushed") {
        return NextResponse.json({ error: "This plan is already live on Meta." }, { status: 409 });
      }
    }

    // ── Atomic launch claim ──
    // The status check at the top is a plain read; two concurrent pushes (double
    // click, retry, two tabs) would both pass it and both create real Meta
    // campaigns = double spend. Claim `pushing` with a conditional UPDATE that
    // only succeeds from a non-in-flight status. Exactly one request wins; the
    // loser gets zero rows back and aborts here, before any Meta call. The claim
    // is released back to `draft` in the stream's catch so a failed push can retry.
    const { data: claimed } = await supabase
      .from("campaign_plans")
      // ⚠️ `updated_at` is the claim's clock — the staleness check above reads it,
      // so it has to be stamped here rather than left to whatever last wrote the row.
      .update({ status: "pushing", updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", user.id)
      .neq("status", "pushing")
      .neq("status", "pushed")
      .select("id");
    if (!claimed || claimed.length === 0) {
      log("blocked_already_launching", { priorStatus: plan.status });
      return NextResponse.json(
        { error: "This plan is already launching. Give it a minute, then try again." },
        { status: 409 }
      );
    }
    // What to restore the claim to if the push fails. A plan already `pushed` never
    // reaches here (blocked above); anything else releases back to editable `draft`.
    const releaseStatus = plan.status === "pushed" ? "pushed" : "draft";

    // ── Stream the real Meta push so the client checklist reflects actual
    //    per-stage progress (not a blind timer). All the fast gates above
    //    returned JSON; from here we hand back an SSE stream. The client
    //    branches on Content-Type: text/event-stream → live progress.
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (obj) => {
          try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`)); }
          catch { /* controller already closed */ }
        };
        // Readiness checks (the "review" stage) passed above, so it's done the
        // moment the stream opens; campaign creation is what's next.
        send({ type: "stage", key: "review", state: "done" });
        send({ type: "stage", key: "campaign", state: "active" });

        // Wrap the console logger so every push step also emits a UI stage.
        const streamLog = (step, fields = {}) => {
          log(step, fields);
          const stage = stageEventFor(step, fields);
          if (stage) send({ type: "stage", ...stage });
        };

        try {
          log("push_to_meta_start", { campaignName, pixelId });
          // Durable image hashes (Option B): upload each creative image to Meta so the push
          // references hashes, not transient URLs Meta may fail to download. Best-effort —
          // falls back to the URL per ad on any failure.
          await ensureMetaImageHashes(accessToken, adAccountId, generatedAds);

          // Create the Instant Forms this plan needs, from the specs saved in the
          // fact sheet (the form editor never calls Meta — it just stores specs).
          // This runs BEFORE any campaign is created: it stamps each ad's
          // metadata.lead_form_id and returns the campaign-default form id, which
          // we inject as plan_data.lead_form_id so push resolves it exactly like a
          // pre-created form. A permission/spec problem fails cleanly right here.
          const leadForms = await ensureLeadFormsForPush({
            planData: plan.plan_data, generatedAds: generatedAds || [],
            accessToken, pageId: adsPageId,
            storedPageToken: integration.metadata?.page_access_token || null,
            storedPageId: integration.metadata?.page_id || null,
            campaignName, log: streamLog,
          });
          if (leadForms.error) {
            if (leadForms.rawError) console.error("[plans/push:lead-form]", leadForms.rawError);
            // No campaign exists yet (this runs before pushPlanToMeta), so throwing
            // is a clean abort — the catch releases the launch claim for retry.
            throw new Error(leadForms.error);
          }
          const planDataForPush = leadForms.planFormId
            ? { ...plan.plan_data, lead_form_id: leadForms.planFormId, lead_form_name: leadForms.planFormName }
            : plan.plan_data;

          const result = await pushPlanToMeta({
            accessToken, adAccountId,
            planData: planDataForPush, campaignName,
            experiments: experiments || [], generatedAds: generatedAds || [],
            pixelId,
            brandKit: brandKitForPush,
            // Identity resolved above: real IG account, the research IG (if
            // linked to this Page), or a Page-Backed IG created on confirm.
            pageId: adsPageId,
            instagramUserId,
            defensiveExclusionAudienceId, log: streamLog, timeZone,
          });

          // All-or-nothing guard. The campaign + ad sets may have landed while
          // every creative/ad failed (e.g. Meta couldn't fetch the image). That
          // is a FAILED push — never mark the plan "pushed" (it would lock retry)
          // and never report success. Roll back the empty campaign(s) so a retry
          // starts clean, then surface the real error.
          const adsCreatedCount = result.campaignResults.reduce((s, r) => s + r.createdAds.length, 0);
          const creativeFailures = result.campaignResults.map((r) => r.creativeWarning).filter(Boolean);
          if (adsCreatedCount === 0 && creativeFailures.length > 0) {
            for (const r of result.campaignResults) {
              if (!r.metaCampaignId) continue;
              try {
                await archiveCampaign(accessToken, r.metaCampaignId);
              } catch (e) {
                console.warn("[plans/push] rollback archive failed", { campaign: r.metaCampaignId, err: e.message });
              }
            }
            log("push_rolled_back", { reason: "zero_ads_created", failures: creativeFailures.length });
            const msg = creativeFailures[0]?.message || "Meta could not create the ad creatives.";
            throw new Error(`No ads were created — ${msg} The empty campaign was rolled back, so you can fix it and push again.`);
          }

          send({ type: "stage", key: "finalize", state: "active" });

          // ── Store Meta IDs in DB (multi-campaign) ──
          // push.js carries campaignEntityId only when plan_data.campaigns[] has
          // a campaign_entity_id. Many plans don't (the id lives on the plan as
          // campaign_entity_id / campaign_entity_ids), which left the campaigns
          // row unlinked — status stuck on "planning", meta_campaign_id null.
          // Fall back to the plan's single campaign entity so the row reliably
          // reflects the launch.
          const planEntityFallback =
            plan.campaign_entity_id ||
            (Array.isArray(plan.campaign_entity_ids)
              ? (plan.campaign_entity_ids[0]?.id ||
                 (typeof plan.campaign_entity_ids[0] === "string" ? plan.campaign_entity_ids[0] : null))
              : null);
          const entityIdFor = (campaignResult) =>
            campaignResult.campaignEntityId ||
            (result.campaignResults.length === 1 ? planEntityFallback : null);
          const campaignEntityIds = [];
          for (const campaignResult of result.campaignResults) {
            const entityId = entityIdFor(campaignResult);
            if (entityId) {
              await supabase.from("campaigns")
                // Paused on Meta, never been live. went_live_at stays null, which
                // is what makes the UI derive the "In Meta drafts" label (vs a
                // "Paused" campaign that ran then stopped). go-live sets "live".
                // pushed_at opens the ad-review approval poll window (Meta reviews
                // ads on creation, even while paused — see cron/sync-ad-review).
                .update({ meta_campaign_id: campaignResult.metaCampaignId, status: "paused", pushed_at: new Date().toISOString() })
                .eq("id", entityId);
              campaignEntityIds.push({ id: entityId, role: campaignResult.campaignRole });
            }
          }

          // ── Record every ad Meta created ──
          // EVERY one, not the first per creative: one creative launched into two ad sets is
          // two Meta ads, and keeping only the first is how the second went untracked. The ads
          // are already live on Meta, so a failed record is logged, never thrown — failing here
          // would leave the plan launchable again over ads that already exist.
          const recorded = await recordLaunchedAds({
            supabase, userId: user.id, planId: id,
            campaignResults: result.campaignResults,
            entityIdFor,
            generatedAds,
            creativeIds: prepared.creativeIds,
          });
          log("ads_recorded", recorded);

          // ── Update plan status + audit ──
          const gamePlan = plan.plan_data?.game_plan || {};
          const checkpoints = gamePlan.checkpoints || [];
          const firstCheckpointDay = checkpoints.length > 0
            ? Math.min(...checkpoints.map((cp) => cp.day))
            : null;

          const primaryCampaignId = result.campaignResults[0]?.metaCampaignId || null;

          // Persist Meta ad set IDs back into plan_data so audience-level learnings
          // (Phase 4C) can map winner_entity_id → audience_type after the campaign runs.
          const resultsByRole = new Map(result.campaignResults.map((r) => [r.campaignRole, r]));
          const planCampaigns = (plan.plan_data?.campaigns || []).map((c) => {
            const res = resultsByRole.get(c.campaign_role) || resultsByRole.get("combined");
            if (!res?.adSetMappings) return c;
            return {
              ...c,
              meta_campaign_id: res.metaCampaignId,
              ad_sets: (c.ad_sets || []).map((as, i) => ({
                ...as,
                // The name Meta got, so the plan and Ads Manager read the same.
                name: res.adSetMappings[i]?.name || as.name,
                meta_adset_id: res.adSetMappings[i]?.meta_adset_id || as.meta_adset_id || null,
              })),
            };
          });
          const updatedPlanData = {
            ...plan.plan_data,
            campaigns: planCampaigns.length > 0 ? planCampaigns : plan.plan_data?.campaigns,
            game_plan: {
              ...gamePlan,
              launch_date: new Date().toISOString(),
              next_checkpoint_day: firstCheckpointDay,
            },
          };

          const planUpdate = {
            status: "pushed",
            plan_data: updatedPlanData,
            updated_at: new Date().toISOString(),
          };
          if (campaignEntityIds.length > 0) {
            planUpdate.campaign_entity_ids = campaignEntityIds;
          }

          // ⚠️ CHECKED, RETRIED ONCE, AND LOUD. This write used to be fire-and-forget. On
          // 2026-10-29 it did not land: the ads were live on Meta and the plan sat on `pushing`,
          // which the stale-claim release turns back into `draft` after STALE_CLAIM_MS, and a
          // draft can be launched again, so the next click would have made a second campaign.
          const savePlan = () => supabase.from("campaign_plans")
            .update(planUpdate)
            .eq("id", id).eq("user_id", user.id)
            .select("id");
          let saved = await savePlan();
          if (saved.error || !saved.data?.length) saved = await savePlan();
          if (saved.error || !saved.data?.length) {
            console.error("[plans/push] plan NOT marked pushed after a successful launch — ads are live on Meta:", {
              planId: id, metaCampaignIds: result.campaignResults.map((r) => r.metaCampaignId),
              error: saved.error?.message || "no row updated",
            });
            log("plan_save_failed", { error: saved.error?.message || "no row updated" });
          }

          await appendAuditEntry(supabase, id, {
            action: "plan_launched",
            version: plan.version || 1,
            trigger: "push_to_meta",
            action_type: "status_change",
            by: "user",
            snapshot: buildStrategicSnapshot(updatedPlanData),
            pixel: pixelId,
            meta_campaign_id: primaryCampaignId,
            meta_campaign_ids: result.campaignResults.map((r) => r.metaCampaignId),
          });

          const totalAds = result.campaignResults.reduce((sum, r) => sum + r.createdAds.length, 0);
          const totalAdSets = result.campaignResults.reduce((sum, r) => sum + (r.adSetIds?.length || 0), 0);
          // Bubble up any per-campaign creative warnings (e.g. App in Dev mode →
          // creatives can't be created, but campaign + ad sets did land).
          const creativeWarnings = result.campaignResults
            .map((r) => r.creativeWarning).filter(Boolean);

          const aiLabel = await resolveAiLabelAds(
            supabase, user.id, result.campaignResults, generatedAds || [],
          );

          send({ type: "stage", key: "finalize", state: "done" });
          log("push_complete", {
            campaignsCreated: result.campaignResults.length,
            adSetsCreated: totalAdSets, adsCreated: totalAds,
            creativeWarnings: creativeWarnings.length,
            metaCampaignId: primaryCampaignId,
            aiLabelAds: aiLabel.ads.length,
          });
          send({
            type: "result",
            success: true,
            run_id: runId,
            plan_id: plan.id,
            ad_account_id: adAccountId,
            meta_campaign_id: primaryCampaignId,
            meta_campaign_ids: result.campaignResults.map((r) => r.metaCampaignId),
            campaigns_created: result.campaignResults.length,
            ad_sets_created: totalAdSets,
            ads_created: totalAds,
            warnings: checks.warnings,
            creative_warnings: creativeWarnings,
            // The ads the owner must tick Meta's AI-media box on — name plus the
            // Meta ad ids behind it, so the modal links straight to them — and how
            // many ads launched in total, so it can say "2 of 3".
            ai_label_ads: aiLabel.ads,
            ai_label_total: aiLabel.total,
            // Business Manager id, so the ad-editor deep link is scoped the way
            // Ads Manager's own URLs are. Null on a personal ad account.
            business_id: integration.metadata?.business_id || null,
          });
        } catch (err) {
          // pushPlanToMeta archives any partially-created campaign before it
          // throws, so nothing is left running on Meta when we report failure.
          console.error("[plans/push:stream]", err);
          log("push_error", { message: err.message });
          // Release the launch claim so the user can retry. Guarded on status still
          // being `pushing` so we never clobber a `pushed` set by a racing success.
          try {
            await supabase.from("campaign_plans")
              .update({ status: releaseStatus })
              .eq("id", id).eq("user_id", user.id).eq("status", "pushing");
          } catch (releaseErr) {
            console.warn("[plans/push] claim release failed:", releaseErr.message);
          }
          send({ type: "error", error: humanizeMetaError(err) });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (err) {
    console.error("[plans/push]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

