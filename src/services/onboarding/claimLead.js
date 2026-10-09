/**
 * The work a stranger watched Blot do becomes theirs.
 *
 * ⚠️ A SERVICE, NOT A ROUTE, BECAUSE TWO CALLERS NEED IT AT DIFFERENT MOMENTS.
 *   - /auth/callback runs it BEFORE it decides where to send a new account. That
 *     ordering is the whole point: the callback routes on `onboarding_completed`,
 *     and a claim that lands afterwards has already missed the decision — which
 *     is exactly how a fully-onboarded visitor ended up on /onboarding being
 *     asked to onboard again.
 *   - ClaimLead (in the platform layout) runs it for the path the callback never
 *     sees: an email confirmation link opened in a different browser.
 *
 * ⚠️ IDEMPOTENT, AND THE IDEMPOTENCY IS IN POSTGRES RATHER THAN IN THIS FILE.
 * markClaimed updates WHERE claimed_by IS NULL and returns nothing when the row
 * was already taken, so those two callers racing on the same cookie cannot both
 * write a brand kit. A check in JS between two round trips is exactly the window
 * where both would see "unclaimed".
 *
 * ⚠️ THE ROW IS COPIED, NEVER MOVED. onboarding_leads keeps its contents after
 * the claim. That is what makes a second call cheap and safe, and it keeps the
 * record of what we showed someone before they paid us anything.
 *
 * ⚠️ EVERY STEP IS BEST EFFORT AND THIS NEVER THROWS. It runs during a redirect
 * into the app. A brand kit that saved its business row and lost its
 * landing-page audit is worth far more than a failed login.
 */

import { after } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { enrollInTutorial } from "@/lib/tutorial/enrollTutorial";
import { OFFER_TYPES } from "@/lib/tutorial/tutorialSteps";
import { resolveBusinessType } from "@/lib/ads/business/businessType";
import { pullSiteProducts } from "@/services/products/pullSiteProducts";
import { persistBrandKit, fetchAndSaveLogo } from "@/services/brand/persistBrandKit";
import { storeAudit } from "@/services/analysis/onDemand/pageAuditStore";
import { persistPageShots } from "@/services/analysis/onDemand/pageShots";
import { isSpeedOnly } from "@/lib/onboarding/leadAuditShape";
import { surveyColumns } from "@/lib/onboarding/surveyColumns";
import { recordSurveyResponse } from "@/lib/onboarding/surveyResponse";
import { getLead, markClaimed } from "@/lib/onboarding/leadStore";
import { storeResearchRun } from "@/services/research/researchRunStore";
import { COMPETITOR_RESEARCH_ENABLED } from "@/lib/ads/research/competitorResearchEnabled";
import { deriveSubject } from "@/lib/ads/research/researchSubject";

/**
 * The landing-page read, into the table the panel already reads from.
 *
 * ⚠️ THE PICTURES ARE PERSISTED HERE, NOT DURING THE ANALYSIS. The page-shots
 * bucket is keyed by user folder and there was no user then, so the pre-signup
 * panel renders from Firecrawl's own screenshot links. Those expire in days —
 * fine for a session, not for an audit kept for thirty. Now that a folder
 * exists, the evidence gets a permanent home.
 *
 * ⚠️ AN EXPIRED LINK COSTS THE PICTURES, NEVER THE READ. Someone who comes back
 * a week later off the lead email gets their findings with no screenshots, which
 * the viewer already handles. Losing the whole audit over a dead image URL would
 * be the wrong trade in every case.
 */
/**
 * The competitor research, into the table the Research panel reads from.
 *
 * ⚠️ THIS USED TO BE THROWN AWAY, AND IT WAS THE WORST THING THE CLAIM DID. The
 * brand read, the logo and the page audit all crossed over; the deepest work of
 * the three — a real competitive set, each rival's whole library counted, and
 * the patterns behind the signup wall — was computed for a stranger, shown once,
 * and dropped the moment they became a customer. The signed-in product was
 * literally weaker than the demo that sold it.
 *
 * ⚠️ THE WINNERS ARRIVE UNLOCKED, AND THAT IS THE POINT. `lead.competitors`
 * is the server-side row, so it still carries the patterns toPublicCompetitors
 * strips for a browser. What was walled to earn the signup is the first thing
 * the account opens on, which is the promise being kept rather than a feature
 * being given away.
 *
 * ⚠️ NO PRODUCT TO TIE IT TO. Products arrive later, from Shopify or by hand, so
 * this run is about the business rather than about one thing it sells. Recorded
 * honestly as null rather than guessed at — the same call claimAudit makes.
 */
async function claimCompetitors({ supabase, userId, lead }) {
  const competitors = lead?.competitors;
  if (!competitors?.brands?.length) return null;

  const businessName = lead.brand?.analysis?.business_name || null;
  return storeResearchRun({
    supabase,
    userId,
    research: competitors,
    subject: deriveSubject({ businessName }),
    productId: null,
    country: "US",
    source: "onboarding",
  });
}

async function claimAudit({ supabase, userId, audit }) {
  if (!audit) return null;

  /**
   * ⚠️ A SPEED-ONLY READ IS NOT AN AUDIT AND MUST NOT BECOME A ROW. Before
   * signup the flow measures the page rather than reading it (see
   * readLeadPageSpeed), so this shape has no verdict, no findings and no
   * screenshots of its own. Writing it into landing_page_audits would hand the
   * new account a report that looks complete and says nothing, and every surface
   * that asks "has this page been audited?" would answer yes — which is exactly
   * how the full read they were promised never gets run.
   *
   * The measurement itself is not lost: pageSpeedCache stores it against the URL
   * with a 24 hour TTL, so the real audit reads a row instead of measuring again.
   */
  if (isSpeedOnly(audit)) return null;

  let shotPaths = audit.shot_paths || null;
  const sources = audit.shot_sources;
  if (!shotPaths && (sources?.mobile || sources?.desktop)) {
    // persistPageShots reads `[viewport].screenshot_url`, which is the shape
    // shot_sources was cut down to — the capture links without the tiles.
    shotPaths = await persistPageShots(
      {
        mobile: sources.mobile ? { screenshot_url: sources.mobile } : null,
        desktop: sources.desktop ? { screenshot_url: sources.desktop } : null,
      },
      { supabase, userId },
    ).catch((err) => {
      console.warn("[claim] page shots failed:", err.message);
      return null;
    });
  }

  return storeAudit({
    supabase,
    userId,
    audit: { ...audit, shot_paths: shotPaths },
    // No product to match against: the read was made before this person had a
    // catalogue. The audit records that honestly rather than guessing at one.
    productId: null,
    objective: null,
  });
}

/** The survey answers, into all three places the signed-in flow writes them. */
async function claimSurvey({ supabase, user, survey, websiteUrl, industry, pullingProducts }) {
  // Runs even with nothing to copy: the `claimedFromLead` marker below is what
  // tells the post-signup flow not to re-ask, and a lead whose analysis failed
  // still answered the questions it did ask.
  if (!survey && !websiteUrl && !industry) return;

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("user_profiles")
    .select("onboarding_state")
    .eq("user_id", user.id)
    .maybeSingle();

  // Merged, not replaced. The profile row exists by the time this runs (the
  // signup trigger makes it), and it may already carry a step the user reached.
  const state = {
    ...(profile?.onboarding_state || {}),
    websiteUrl: websiteUrl || profile?.onboarding_state?.websiteUrl || null,
    // ⚠️ THEY ALREADY CONFIRMED THE BUSINESS, TWICE — once on the "is this your
    // website" card and again on the industry gate they just passed through.
    // Without this the post-signup flow would put them back on a brand review
    // they have already done, which is the exact "did it lose my work" moment
    // this whole project exists to avoid.
    businessConfirmed: true,
    /**
     * ⚠️ WRITTEN HERE AND NOWHERE ELSE. lib/onboarding/steps.js skips the
     * website, survey and brand-review steps for exactly the accounts carrying
     * this flag, and for no others.
     *
     * It has to be its own marker rather than an inference from `websiteUrl`
     * being present: the OLD website step sets that same field when it is
     * answered, so keying off it would pull the step out from under every
     * account already mid-onboarding and slide their stored currentStep one
     * place along. Someone sitting on the name step would come back to the
     * survey.
     */
    claimedFromLead: true,
    survey: { ...(profile?.onboarding_state?.survey || {}), ...(survey || {}) },
  };

  /**
   * ⚠️ THE CLAIM COMPLETES ONBOARDING, AND THAT IS THE WHOLE POINT OF THE
   * PROJECT. This account answered the website, the business confirmation, the
   * survey and the industry BEFORE it existed. Leaving onboarding_completed
   * false sends them from a twenty-minute onboarding straight into a second one,
   * which is the exact experience signup-last was built to delete.
   *
   * ⚠️ IT ALSO SKIPS THE PAYWALL, because the paywall is the last step of that
   * flow. That is a REVENUE decision riding on a UX one. If the paywall needs to come back for these
   * users it belongs somewhere on /home, not behind a flow they have finished.
   */
  await admin
    .from("user_profiles")
    .update({
      onboarding_state: state,
      onboarding_completed: true,
      onboarding_completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      ...surveyColumns(state.survey),
    })
    .eq("user_id", user.id);

  /**
   * ⚠️ THE WELCOME TUTORIAL IS ENROLLED HERE, AND THAT IS THE ELIGIBILITY RULE
   * IN FULL. This line and the one in /api/onboarding/complete are the only two
   * places an account is ever enrolled, and both sit exactly where
   * `onboarding_completed` goes true — a write no existing account will ever
   * pass through again. So the tutorial can lock a brand-new workspace and can
   * never lock one that was already being used. See lib/tutorial/enrollTutorial.
   *
   * After the update above rather than merged into it: enrolling reads
   * `getting_started`, and folding it in would mean carrying that read through
   * everything above for a once-per-account write.
   */
  const tutorialConversationId = await enrollInTutorial(admin, user.id, { pullingProducts });

  // The third copy, on a table with no FK to the user, so acquisition data
  // survives the account being deleted.
  await recordSurveyResponse(user, state.survey);

  if (industry) {
    await supabase
      .from("business_profiles")
      .update({ industry })
      .eq("user_id", user.id);
  }
  return tutorialConversationId;
}

/**
 * Does this account already have a business on it?
 *
 * ⚠️ `source_url` IS THE TEST, NOT THE ROW'S EXISTENCE. persistBrandKit creates
 * an empty business_profiles row on first write and Shopify hydration creates
 * one of its own, so "has a row" is true for accounts that have never had a
 * website read. The URL is the thing this claim is about to overwrite, and it is
 * the same column websiteHasAccount keys on — one definition of "this account
 * has a business", checked from both directions.
 *
 * ⚠️ A FAILED LOOKUP READS AS EMPTY, WHICH IS THE OPPOSITE OF THE OAUTH GUARD'S
 * DEFAULT AND IS CORRECT FOR BOTH. There the uncertain answer costs a stranger
 * their signup; here it costs a new account the onboarding it just finished, and
 * the account it would be protecting is one the door guard has already turned
 * away. Same rule underneath: fail toward the person who is mid-flow.
 */
async function accountHasBusiness(userId) {
  const { data, error } = await createAdminClient()
    .from("business_profiles")
    .select("id")
    .eq("user_id", userId)
    .not("source_url", "is", null)
    .limit(1);

  if (error) {
    console.error("[claim] business lookup failed:", error.message);
    return false;
  }
  return Boolean(data?.length);
}

/**
 * @returns {Promise<{claimed: boolean, reason?: string, brand?: boolean, audit?: boolean, auditId?: string|null}>}
 */
export async function claimLeadForUser({ supabase, user, token }) {
  if (!token || !user?.id) return { claimed: false, reason: "no_lead" };

  const lead = await getLead(token);
  if (!lead) return { claimed: false, reason: "no_lead" };

  // Already claimed — by an earlier call, or by a different account. Either way
  // there is nothing to do and nothing to report as an error.
  if (lead.claimed_by) {
    return { claimed: lead.claimed_by === user.id, reason: "already_claimed" };
  }

  /**
   * ⚠️ A CLAIM FILLS AN EMPTY ACCOUNT. IT NEVER OVERWRITES A FULL ONE.
   *
   * Everything below assumes the destination is blank — persistBrandKit updates
   * the branding row, claimSurvey replaces `onboarding_state` and the survey
   * columns, and the industry gets stamped on business_profiles. That assumption
   * was real and never checked, so an established account that reached this
   * function had a stranger's onboarding written over its brand kit. Silently,
   * and with no way back: the row it replaced is not kept anywhere.
   *
   * ⚠️ THIS IS THE SAFE, NOT THE DOOR. rejectExistingOAuthSignup stops the known
   * way in — a customer picking their existing Google account at the end of
   * /start. This assumes that guard will eventually be bypassed by a path nobody
   * anticipated, and makes the worst case "nothing happened" rather than "a
   * customer's brand kit is now somebody else's". Any future caller inherits it
   * without having to know the history.
   *
   * ⚠️ IT ASKS WHETHER THE DESTINATION IS EMPTY, NOT WHOSE LEAD THIS IS. Matching
   * the lead's email against the account would refuse the legitimate case (the
   * address is editable in the drawer, and Google's chooser offers others), and
   * comparing timestamps infers intent from clock order — a proxy that fails
   * silently, which is worse than not guarding at all. Emptiness is a fact about
   * the rows being written, checkable at the moment of writing.
   *
   * ⚠️ ABOVE markClaimed, WHICH IS THE ONLY PLACE IT WORKS. Stamping first would
   * burn the lead on the account that was refused, and `markClaimed` only fires
   * WHERE claimed_by IS NULL — so the account they go on to create correctly
   * would find the row already taken and inherit nothing.
   */
  if (await accountHasBusiness(user.id)) {
    console.warn("[claim] refused: account already has a business", user.id);
    return { claimed: false, reason: "account_not_empty" };
  }

  // ⚠️ THE STAMP GOES FIRST, BEFORE ANY OF THE COPYING. It is the lock: whoever
  // wins this update does the work, and everyone else returns above. Stamping
  // afterwards would leave the whole copy racing with itself.
  const claimed = await markClaimed(token, user.id);
  if (!claimed) return { claimed: false, reason: "already_claimed" };

  const brand = claimed.brand || null;
  // Only a business with a shelf, and only with a site to read it from.
  const pullingProducts = Boolean(claimed.website_url) && !OFFER_TYPES.has(resolveBusinessType({
    industry: claimed.industry || brand?.analysis?.industry,
    description: brand?.analysis?.business_description,
  }));
  const results = { brand: false, audit: false, auditId: null, research: false, researchId: null };

  try {
    if (brand) {
      // ⚠️ THE SAME WRITER THE IMPORT ROUTE USES. A claimed account and an
      // imported one have to end up in identical columns, or the difference
      // surfaces months later as an ad that looks wrong for untraceable reasons.
      await persistBrandKit({
        supabase,
        userId: user.id,
        url: claimed.website_url,
        analysis: {
          ...brand.analysis,
          // The gate's answer wins over the classifier's. They confirmed it by
          // hand, and it is what declares Meta's special ad categories.
          ...(claimed.industry ? { industry: claimed.industry } : {}),
        },
        visualProfile: brand.visual_profile,
        adGuidance: brand.ad_guidance,
        feedstock: brand.feedstock,
        scrapedPages: brand.scraped_pages,
        // ⚠️ THE BRAND CRAWL'S SHOT FIRST, THE IDENTITY'S SECOND. The confirmation
        // step stopped taking a screenshot — it was the slowest part of the one
        // screen a visitor waits on, and this was its only reader. The crawl
        // photographs the same homepage anyway, and that is the shot the visual
        // profile was actually derived from. The fallback is for leads captured
        // before the change, which still carry a URL on `identity`.
        homepageScreenshotUrl: brand.homepage_screenshot_url || claimed.identity?.screenshot_url || null,
      });
      results.brand = true;

      /**
       * ⚠️ AFTER THE REDIRECT, NOT BEFORE IT. It downloads from their server
       * with a 10 second timeout, and every second of it was a second on a blank
       * page between "confirm email" and the tutorial. Nothing on the first
       * screen shows the logo. Admin client: the request's cookies are gone by
       * then, and every write it makes is scoped by user id.
       */
      if (brand.logo_url) {
        after(() => fetchAndSaveLogo(brand.logo_url, user.id, brand.analysis?.business_name, createAdminClient())
          .catch((err) => console.warn("[claim] logo failed:", err.message)));
      }
    }
  } catch (err) {
    console.error("[claim] brand failed:", err.message);
  }

  try {
    const stored = await claimAudit({ supabase, userId: user.id, audit: claimed.audit });
    results.audit = Boolean(stored);
    results.auditId = stored?.id || null;
  } catch (err) {
    console.error("[claim] audit failed:", err.message);
  }

  /**
   * ⚠️ THE CLAIM IS WHY AN OWNER HAS A RUN THEY NEVER STARTED. It copies the
   * signup analysis in as run #1, which is the right behaviour when the feature
   * is on and a way to seed a hidden panel with a bad report when it is off.
   */
  if (COMPETITOR_RESEARCH_ENABLED) {
    try {
      const run = await claimCompetitors({ supabase, userId: user.id, lead: claimed });
      results.research = Boolean(run);
      results.researchId = run?.id || null;
    } catch (err) {
      console.error("[claim] competitors failed:", err.message);
    }
  }

  try {
    // claimSurvey is where enrolment happens; the thread it makes is where the
    // callback sends them.
    results.tutorialConversationId = await claimSurvey({
      supabase,
      user,
      survey: claimed.survey,
      websiteUrl: claimed.website_url,
      industry: claimed.industry,
      pullingProducts,
    });
  } catch (err) {
    console.error("[claim] survey failed:", err.message);
  }

  /**
   * ⚠️ THE TUTORIAL'S PRODUCT PULL STARTS HERE, AT SIGNUP, NOT ON THE STEP
   * (owner's call 2026-10-09). On the step it was a minute of waiting at the
   * moment the owner wanted to make something; started now, it is usually done
   * by the time they pick a task. Same code and the same trial credits as the
   * step's button (pullSiteProducts). Marked running in the enrolment write, and
   * its outcome lands on progress for the step to read.
   *
   * After the redirect, with the admin client: the request's cookies are gone
   * by then, and every read and write in it is scoped by user id.
   */
  if (pullingProducts) after(() => pullSiteProducts({ supabase: createAdminClient(), user }));

  return { claimed: true, ...results };
}
