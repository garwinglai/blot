/**
 * GET  /api/tutorial — the welcome tutorial's progress, plus the live signals it
 *                      cannot know on its own.
 * POST /api/tutorial — record a step, a skip, the chat it lives in, or the end.
 *
 * ⚠️ THIS REPLACED /api/getting-started ENTIRELY. That route answered the same
 * question for the floating checklist, which the tutorial supersedes. Two
 * trackers reading two subsets of one jsonb column is how "you have connected
 * Meta" and "connect Meta" end up on screen at the same time.
 *
 * ⚠️ THE STEP POINTER IS NEVER STORED. Everything here writes evidence — this
 * was done, this was skipped — and lib/tutorial/tutorialSteps derives where the
 * owner is from it. So a second tab, an out-of-order write, or a connection made
 * in Settings can all land without the pointer ever disagreeing with the facts.
 *
 * ⚠️ `active` IS FALSE FOR EVERY PRE-EXISTING ACCOUNT AND THAT IS THE POINT. The
 * `tutorial` object only exists on accounts enrolled by enrollTutorial, which
 * runs at the moment onboarding completes. No object means no gate, so the lock
 * can never close over an account that was already using the product.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { DONE_KEYS, SKIPPABLE_STEP_IDS, isTutorialActive } from "@/lib/tutorial/tutorialSteps";
/**
 * ⚠️ resolveBrandLogoUrl, NOT `brandKit.logo_url`. Two of the three brand-kit
 * builders fall back to the homepage SCREENSHOT when there is no logo asset, so
 * `logo_url` can be a shrunken picture of a web page. That is fine as a
 * thumbnail and wrong as "your mark" on the card asking to read their site. This
 * helper resolves the logo asset explicitly and returns null when there is not
 * one, which is what the card is built to handle.
 */
import { resolveBrandLogoUrl } from "@/lib/ads/creative/resolveBrandLogo";

// The three activation tasks that outlive the tutorial itself. Shared with the
// server-side writer so this allowlist and that one cannot drift apart.
import { TASK_KEYS } from "@/lib/tutorial/taskSignals";
// Shopify's own product_type is free text, so the enum check is the only one
// that means anything here. See constants/productTypes.
import { normalizeProductType } from "@/constants/productTypes";

const EMPTY = { active: false, progress: null, signals: {}, tasks: {} };

export async function GET() {
  const { user, error, supabase } = await getAuthUser();
  if (error || !user) return NextResponse.json(EMPTY);

  const { data: profile } = await supabase
    .from("user_profiles")
    /**
     * ⚠️ `f_name` IS FOR THE GREETING AND NOTHING ELSE. The walkthrough opens
     * "Hi Austin", which is the one line in the product that has to sound like it
     * knows who turned up. It is frequently null — email signups never supply a
     * name and Google hands us one string that may be a single word — so every
     * reader has to fall back rather than print a gap after "Hi".
     */
    .select("onboarding_completed, getting_started, f_name")
    .eq("user_id", user.id)
    .single();

  const gs = profile?.getting_started || {};
  const progress = gs.tutorial || null;

  // No enrolment, no gate, and no reason to run six more queries.
  if (!progress) return NextResponse.json(EMPTY);

  const [integrations, products, audits, campaigns, plans, business, logoUrl] = await Promise.allSettled([
    supabase.from("user_integrations").select("platform, ad_account_id, metadata").eq("user_id", user.id).eq("is_active", true),
    // ⚠️ NOT `.limit(1)` ANY MORE — hasProductDetails asks whether ANY product is
    // configured, and the first row is rarely the one they filled in. Capped well
    // under PostgREST's silent 1000-row ceiling; a catalogue past 200 rows with
    // nothing configured in it is answering "no" either way.
    supabase.from("products").select("shopify_product_id, margin_percent, product_type").eq("user_id", user.id).limit(200),
    // ⚠️ created_at COMES BACK TOO, because "is there an audit" and "did the
    // audit I just started finish" are different questions and only the second
    // one can drive a progress row. See latestAuditAt below.
    supabase.from("landing_page_audits").select("id, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(1),
    supabase.from("campaigns").select("id").eq("user_id", user.id).limit(1),
    supabase.from("campaign_plans").select("id").eq("user_id", user.id).limit(1),
    supabase.from("business_profiles").select("source_url, business_name").eq("user_id", user.id).single(),
    /**
     * ⚠️ THE OWNER'S OWN LOGO, FOR ONE CARD. The tutorial's first step asks
     * permission to read their site, and a card carrying their mark and their
     * domain is a question about THEIR business rather than a generic consent
     * dialog. Best effort by contract — it returns null rather than a stand-in.
     */
    resolveBrandLogoUrl(supabase, user.id),
  ]);

  const value = (r) => (r.status === "fulfilled" ? r.value.data : null);

  /**
   * ⚠️ A META ROW IS NOT A META CONNECTION. Granting OAuth with no ad accounts
   * still inserts a row (ad_account_id null, setup_required true) so Settings can
   * walk the owner through Events Manager. Counting that as connected would tick
   * the last step of the tutorial on a connection Blot cannot spend through, and
   * every campaign built afterwards would fail at push. Same rule the old
   * checklist used, and it is the one that actually gets people connected.
   */
  const metaRows = (value(integrations) || []).filter((i) => i.platform === "meta");
  const metaConnected = metaRows.some((i) => i.ad_account_id && !i.metadata?.setup_required);
  /**
   * ⚠️ GRANTED META BUT HAS NO SPENDABLE AD ACCOUNT, WHICH IS A DEAD END RATHER
   * THAN A FAILURE. The OAuth worked, so nothing errors and TutorialConnectCard
   * never offers its escape — but `metaConnected` stays false forever, so the
   * step cannot complete and the walkthrough traps them. Anyone who has not set
   * up Business Manager yet lands exactly here. The card reads this to offer a
   * skip on a connection that succeeded and still cannot run a campaign.
   */
  const metaNoAdAccount = !metaConnected && metaRows.length > 0;

  /**
   * How many of the products the tutorial pulled are configured, out of how many
   * it pulled.
   *
   * ⚠️ SCOPED TO THE SCRAPED ROWS, NOT THE WHOLE CATALOGUE. "Set them on every
   * product" is a trap for somebody with forty imported from Shopify, and "set
   * them on one" was too loose — one filled-in product ticked the step while the
   * other two sat empty, which is the bug this replaces. The rows the tutorial
   * itself created are the honest denominator: it pulled three, so it asks for
   * three. See scrape-products for the `manual-scan-` prefix.
   *
   * ⚠️ FALLS BACK TO THE WHOLE LIST WHEN THE SCRAPE FOUND NOTHING, because then
   * every product is one the owner added by hand and there is no other set to
   * count. Requiring all of those is fine: they only exist because someone typed
   * them in during this walkthrough.
   */
  const allProducts = value(products) || [];
  const scraped = allProducts.filter((p) => String(p?.shopify_product_id || "").startsWith("manual-scan-"));
  const detailsPool = scraped.length > 0 ? scraped : allProducts;
  const configured = (p) => Number(p?.margin_percent) > 0 && normalizeProductType(p?.product_type);
  const productDetailsTotal = detailsPool.length;
  const productDetailsDone = detailsPool.filter(configured).length;

  return NextResponse.json({
    active: isTutorialActive(progress),
    progress: {
      started_at: progress.started_at || null,
      completed_at: progress.completed_at || null,
      conversation_id: progress.conversation_id || null,
      done: progress.done || {},
      skipped: progress.skipped || {},
    },
    signals: {
      metaConnected,
      hasProducts: (value(products) || []).length > 0,
      metaNoAdAccount,
      /**
       * ⚠️ `margin_percent > 0`, NOT `!= null`. The scrape seeds the column at 0
       * (see scrape-products), so zero IS the unset state here. It costs the
       * ability to describe a genuinely zero-margin product, which is not a
       * product anybody advertises.
       */
      hasProductDetails: productDetailsTotal > 0 && productDetailsDone === productDetailsTotal,
      // Shown on the step's row as "1 of 3 done", so the owner can see what is
      // left rather than guessing why the step has not ticked.
      productDetailsDone,
      productDetailsTotal,
      // ⚠️ ANY ROW COUNTS, because a speed-only pre-signup read never becomes
      // one. claimAudit refuses to write it precisely so this question has an
      // honest answer. See services/onboarding/claimLead.js.
      hasFullAudit: (value(audits) || []).length > 0,
      auditId: (value(audits) || [])[0]?.id || null,
      /**
       * When the newest audit landed, so the tutorial can tell a read it just
       * started from one that was already on the account.
       *
       * ⚠️ THIS IS A SERVER TIMESTAMP COMPARED AGAINST A SERVER TIMESTAMP. The
       * other side of the comparison is `progress.done.page_scan`, which the
       * POST below stamps with its own clock for exactly this reason — a
       * browser clock a few minutes out would otherwise decide whether a
       * one-minute job had finished.
       */
      latestAuditAt: (value(audits) || [])[0]?.created_at || null,
      hasCampaigns: (value(campaigns) || []).length > 0 || (value(plans) || []).length > 0,
      siteUrl: value(business)?.source_url || null,
      businessName: value(business)?.business_name || null,
      // The greeting, in order of preference. See the select above.
      firstName: profile?.f_name || null,
      // Not through `value()` — this settled promise resolves to the URL itself
      // rather than to a Supabase { data } envelope.
      logoUrl: logoUrl.status === "fulfilled" ? logoUrl.value : null,
      onboardingCompleted: Boolean(profile?.onboarding_completed),
    },
    tasks: {
      ad_copied: Boolean(gs.ad_copied),
      // Kept on the same keys the rest of the app already writes, so a campaign
      // built from the Plan tab still ticks the task above the composer.
      first_campaign_created: Boolean(gs.first_campaign_created) || (value(plans) || []).length > 0,
      campaign_analyzed: Boolean(gs.campaign_analyzed),
    },
  });
}

export async function POST(request) {
  const { user, error, supabase } = await getAuthUser();
  if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("getting_started")
    .eq("user_id", user.id)
    .single();

  const gs = profile?.getting_started || {};
  const tutorial = gs.tutorial;
  const next = { ...gs };

  /**
   * ⚠️ TASK SIGNALS ARE WRITTEN EVEN WITH NO TUTORIAL ON THE ACCOUNT. They are
   * the three activation items above the composer, and the surfaces that raise
   * them (the Plan tab, the analysis flow) fire for every account. Refusing them
   * here would make the write silently conditional on enrolment.
   */
  if (typeof body.task === "string" && TASK_KEYS.has(body.task)) {
    next[body.task] = true;
  }

  if (tutorial) {
    const t = { ...tutorial, done: { ...(tutorial.done || {}) }, skipped: { ...(tutorial.skipped || {}) } };

    /**
     * ⚠️ A TIMESTAMP, NOT `true`, AND EVERY READER ALREADY COPES. Each one goes
     * through `Boolean(done[id])`, so a non-empty string behaves exactly as the
     * old flag did — but it also answers "when", which is what lets the landing
     * page step tell a read it started from the four that were already there.
     * Accounts mid-tutorial keep their literal `true` and fall back to the old
     * existence rule; see useTutorialJobs.
     */
    if (typeof body.done === "string" && DONE_KEYS.includes(body.done)) {
      t.done[body.done] = new Date().toISOString();
    }
    if (typeof body.skip === "string" && SKIPPABLE_STEP_IDS.includes(body.skip)) t.skipped[body.skip] = true;
    if (typeof body.conversation_id === "string") t.conversation_id = body.conversation_id;
    // Completion is one-way. Re-sending it must not move the date, or "finished
    // 3 days ago" becomes "finished just now" on every revisit.
    if (body.complete === true && !t.completed_at) t.completed_at = new Date().toISOString();

    next.tutorial = t;
  }

  const { error: writeError } = await supabase
    .from("user_profiles")
    .update({ getting_started: next })
    .eq("user_id", user.id);

  if (writeError) return NextResponse.json({ error: "Failed to update" }, { status: 500 });
  return NextResponse.json({ success: true });
}
