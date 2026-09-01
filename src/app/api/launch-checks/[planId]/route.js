/**
 * GET /api/launch-checks/:planId
 *
 * Returns the HARD, blocking gates the user must fulfill before a plan can be pushed to
 * Meta: Meta account connected, Facebook page selected, funding source configured, and
 * (when the plan needs one) a conversion pixel.
 *
 * Plus the non-blocking half, from buildPreLaunchAdvisories: `advisories` (true and costly, but
 * the owner's call) and `verified` (what Blot checked and found fine). Kept in their own arrays,
 * never mixed into `gates`, so a warning can never read as a blocker.
 *
 * This is the ONE place the "is this campaign ready?" question is answered, at the moment the
 * owner is actually asking it. Push re-verifies at click time, but only to confirm what they
 * already saw here.
 *
 * Response shape:
 * {
 *   gates: [
 *     { id, ok, severity, title, detail, cta: { label, href }, meta? },
 *     ...
 *   ],
 *   advisories: [ { id, title, why, steps: [], url? }, ... ],
 *   verified:   [ { id, title, detail, url? }, ... ],
 *   allHardGatesPassed: boolean,        // every gate has ok:true
 *   generated_at: ISO timestamp
 * }
 *
 * Auth: user-scoped via getAuthUser. Plan ownership verified explicitly
 * (RLS would also catch this; explicit check returns cleaner 404).
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { spendGate } from "@/lib/billing/creditGate";
import {
  checkMetaAccountConnected,
  checkFacebookPageSelected,
  checkFundingSource,
  checkPixel,
  checkLeadForm,
  checkConversionEvent,
} from "@/services/meta/checks";
import { savePixelSelection, pinPixelToPlan } from "@/services/meta/pixelSelection";
import { getPlanAdAccountId } from "@/lib/ads/plan/planAccessors";
import { buildPreLaunchAdvisories } from "@/lib/ads/business/preLaunchAdvisories";
import { planNeedsPixel } from "@/lib/ads/business/planNeedsPixel";

// Live integration status — never serve a cached response. Without these,
// the browser or Next.js's route-handler layer can serve a stale "page not
// selected" payload right after the user finishes embedded signup.
export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Launch checks read the destination page (Firecrawl + vision). Ungated until now.
    const gate = await spendGate(user, supabase);
    if (gate) return gate;
    const { planId } = await params;
    if (!planId || !UUID_PATTERN.test(planId)) {
      return NextResponse.json({ error: "Invalid plan id" }, { status: 400 });
    }

    // ── Plan + ownership
    const { data: plan, error: planErr } = await supabase
      .from("campaign_plans")
      .select("id, user_id, plan_data")
      .eq("id", planId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (planErr) {
      console.error("[launch-checks] plan fetch:", planErr.message);
      return NextResponse.json({ error: planErr.message }, { status: 500 });
    }
    if (!plan) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    // ── Integration row (Meta account)
    // Embedded signup writes one row per granted ad account, so a user with
    // multiple accounts has multiple active rows. Don't use .maybeSingle() —
    // it errors when more than one row matches, which would silently make
    // the gate read "not connected" even though Meta is fully linked.
    // Prefer a row with an ad_account_id; fall back to any active row (so
    // the "no accounts selected" state still surfaces correctly).
    const { data: integrationRows, error: integrationErr } = await supabase
      .from("user_integrations")
      .select("*")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .eq("is_active", true);
    if (integrationErr) {
      console.error("[launch-checks] integration fetch:", integrationErr.message);
    }
    // Resolve the SAME account push will launch on: honor the account pinned
    // to this plan (Review account picker) so the gate detail matches reality,
    // then fall back to the first connected account.
    const pinnedAccountId = getPlanAdAccountId(plan.plan_data);
    const integration =
      (integrationRows || []).find((r) => r.ad_account_id === pinnedAccountId) ||
      (integrationRows || []).find((r) => r.ad_account_id) ||
      (integrationRows || [])[0] ||
      null;

    // ── Run the hard gates (2 sync + 2 async)
    const metaAccount = checkMetaAccountConnected(integration);
    const fbPage = checkFacebookPageSelected(integration, plan.plan_data?.identity);

    // Funding source — only call Meta if the prior gates passed (no
    // point burning an API call when no account is selected). When Meta
    // isn't connected, omit the CTA: the meta_account gate row already
    // owns the Connect Meta action.
    let fundingSource;
    if (metaAccount.ok && integration?.access_token && integration?.ad_account_id) {
      fundingSource = await checkFundingSource({ integration });
    } else {
      fundingSource = {
        id: "funding_source",
        ok: false,
        severity: "hard",
        title: "Funding source configured",
        detail: "Connect Meta first so billing can be verified.",
        cta: null,
      };
    }

    // Conversion pixel — requirement decided by the plan's own structure.
    // Only hits Meta when the plan needs a pixel AND an account is connected
    // (checkPixel handles both gates internally). Returns 'soft' when the
    // pixel exists but isn't firing yet, or isn't required at all.
    let pixelGate = await checkPixel({ planData: plan.plan_data, integration });

    // Auto-select: when there's no real choice to make (exactly one pixel on
    // the account, or a selection the user already made) checkPixel hands the
    // pixel back and we persist + pin it here, so the row reads green without
    // asking the user to pick from a list of one. Persist failure leaves the
    // original not-ok gate — the picker remains the fallback.
    const auto = pixelGate.meta?.autoSelect;
    if (auto?.pixel && integration) {
      try {
        if (auto.source === "single_account_pixel") {
          await savePixelSelection({
            supabase, integration, pixel: auto.pixel, userId: user.id, planId,
          });
        } else {
          await pinPixelToPlan({ supabase, planId, userId: user.id, pixelId: auto.pixel.id });
        }
        const { meta: _drop, ...rest } = pixelGate;
        pixelGate = {
          ...rest,
          ok: true,
          cta: null,
          title: "Conversion pixel ready",
          detail: auto.pixel.name
            ? `"${auto.pixel.name}" is connected and will track conversions for this campaign.`
            : "Your pixel is connected and will track conversions for this campaign.",
          meta: { current: { id: auto.pixel.id } },
        };
      } catch (autoErr) {
        console.error("[launch-checks] pixel auto-select failed:", autoErr?.message);
      }
    }

    // Instant Form leads need their form completed (privacy policy URL) before
    // launch — a pure plan-shape check, no Meta call. Soft (dropped) for any
    // plan that isn't an Instant Form leads plan. The form is per-ad (attaches to
    // the creative), so we load the cohort rows and check EACH ad's own form —
    // the gate reports exactly which ads still need a privacy policy.
    const { data: cohort } = await supabase
      .from("creative_cohort_drafts")
      .select("creatives")
      .eq("plan_id", planId)
      .eq("user_id", user.id)
      .maybeSingle();
    const leadForm = checkLeadForm({ planData: plan.plan_data, creatives: cohort?.creatives || null });

    // Only surface hard, blocking gates — soft advisories are dropped so the
    // launch review shows just the gaps the user must fulfill.
    // Which pixel event counts as a result. Blocks only when the standard event
    // has never fired AND the pixel offers something else it could be — see
    // checkConversionEvent for why a soft warning was not enough.
    const resolvedPixelId = pixelGate.ok ? pixelGate.meta?.current?.id || null : null;
    let conversionEvent = { severity: "soft", ok: true };
    try {
      conversionEvent = await checkConversionEvent({
        planData: plan.plan_data,
        objective: planNeedsPixel(plan.plan_data).objective,
        pixelId: resolvedPixelId,
        accessToken: integration?.access_token || null,
      });
    } catch (err) {
      // A reporting call must never be the reason a launch is blocked.
      console.error("[launch-checks] conversion-event gate failed:", err?.message);
    }

    const gates = [metaAccount, fbPage, fundingSource, pixelGate, conversionEvent, leadForm].filter(
      (g) => g.severity === "hard",
    );

    // ── Everything that does NOT block the launch ────────────────────────
    // One builder owns all of it (pixel blind spot, Instagram identity, the landing page and
    // whether it's still the page these ads point at). Previously these lived in three places
    // firing at three different times, so Review could read "All clear" while a check it
    // couldn't see held something serious. Never blocks, and never breaks the gates: a failure
    // leaves the lists empty rather than failing the whole response.
    const { data: instagramIntegration } = await supabase
      .from("user_integrations")
      .select("metadata")
      .eq("user_id", user.id)
      .eq("platform", "instagram")
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();

    let advisories = [];
    let verified = [];
    try {
      ({ advisories, verified } = await buildPreLaunchAdvisories({
        planData: plan.plan_data,
        integration,
        instagramIntegration,
        pixelId: resolvedPixelId,
        // The gate above already asks this, with the picker attached. Saying it
        // twice would read as two problems, and the copy that stays is the one
        // the owner can act on.
        skipPixelEventAdvisory: conversionEvent.severity === "hard",
      }));
    } catch (err) {
      console.error("[launch-checks] advisories failed:", err?.message);
    }

    return NextResponse.json(
      {
        gates,
        advisories,
        verified,
        allHardGatesPassed: gates.every((g) => g.ok),
        generated_at: new Date().toISOString(),
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (err) {
    console.error("[launch-checks] error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to compute launch checks" },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
