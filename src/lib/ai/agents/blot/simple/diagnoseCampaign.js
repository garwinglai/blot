/**
 * diagnose_campaign — the read that sits between the budget and the angles.
 *
 * ## ⚠️ THE TOOL DOES THE READS. THAT IS THE DESIGN, NOT AN IMPLEMENTATION DETAIL.
 *
 * It takes NO parameters describing what Blot thinks. It cannot, because at the moment
 * it is called Blot has not seen the page, the pixel, or the arithmetic — so any "here
 * is my read" parameter would be a guess the tool then laundered into a fact. Making
 * the tool the only source of the facts means Blot physically cannot write a diagnosis
 * it never grounded, which kills a whole failure class rather than instructing against
 * it.
 *
 * ## The page read pays for itself
 *
 * `resolvePageAudit` reuses any audit of the same URL under 7 days old, and
 * `checkPlanDestination` inside build_campaign goes through the same door. So reading
 * the page HERE means the build reads it for free later — the campaign pays for one
 * page read instead of two, and it happens while every fix is still free rather than
 * after the owner has said yes.
 *
 * `situation: PRE_LAUNCH` is used here for the first time in production. Its framing
 * was written for exactly this moment ("You are the last check before this campaign
 * starts paying for clicks... every fix is free right now, which will not be true
 * tomorrow") and until now nothing passed it — the panel and the build both leave
 * `situation` undefined and take the OWNER_ASKED default.
 *
 * ⚠️ NEVER `inspect_website`. It writes no `landing_page_audits` row, so nothing can
 * reuse it and the build pays for the page a second time.
 */

import { tool } from "ai";
import { z } from "zod";

import { resolvePageAudit, loadAuditProduct, loadAuditBusiness } from "@/services/analysis/onDemand/pageAuditStore";
import { PAGE_SITUATIONS } from "@/services/analysis/onDemand/pageAnalysisBrief";
import { ROUTINE_WAIT_MS } from "@/services/analysis/pageSpeedCache";
import { resolvePixelMappingNeed } from "@/lib/ads/pixel/pixelMappingNeed";
import { resolveBusinessHomepage } from "@/lib/ads/plan/planAccessors";
import { normalizeWebUrl, isWebUrl } from "@/lib/utils/webUrl";
import { meterForLLM } from "@/lib/billing/credits";
import { buildDiagnosisFacts } from "@/lib/ads/business/diagnosisFacts";
import { persistDiagnosisFacts, countUserTurns } from "@/lib/ads/business/campaignDiagnosis";
import { recordDiagnosisFacts, proposeOfferFromPage } from "@/lib/ads/strategy/recordDiagnosis";
import { readStrategyWithLegacy } from "@/lib/ads/strategy/legacyStrategy";
import { fieldStatus } from "@/lib/ads/strategy/readStrategy";
import { STATUS as STRATEGY_STATUS } from "@/lib/ads/strategy/strategyShape";
import { resolveAdAccount } from "@/lib/ads/meta/resolveAdAccount";
import { loadPastMetaAdSets } from "@/lib/ai/agents/strategist/loaders/tier2Loaders";
import { relevanceMatcher } from "@/lib/ai/agents/strategist/relevanceMatcher";
import { persistCacheUpdates, loadSection, TTL } from "@/lib/ai/agents/strategist/contextCache";
import { buildDiagnosisIntent } from "@/lib/ads/business/pastEvidence";
import { tagCampaignsToProduct } from "@/lib/ads/business/tagCampaignProduct";
import { CAMPAIGN_BASELINE_INTENT } from "@/constants/campaignPicker";

/**
 * How much of the owner's own site to hand over.
 *
 * ⚠️ BOUNDED, AND IT IS THE LARGEST UNUSED GROUNDING SOURCE IN THE REPO. `scraped_pages`
 * is populated on 9 of 11 branding rows (avg 3.8 pages), loaded onto ctx.brandKit every
 * single turn, and rendered nowhere — `formatBrandKitAsContext` predates it. It is the
 * owner's own page markdown rather than an LLM's summary of it, which is what makes it
 * safe to quote when `pain_points` is not: there is no merge step to contaminate.
 */
const MAX_PAGES = 3;
const MAX_PAGE_CHARS = 1500;

function slimScrapedPages(brandKit) {
  const pages = brandKit?.scraped_pages;
  if (!Array.isArray(pages) || !pages.length) return null;
  return pages.slice(0, MAX_PAGES).map((p) => ({
    url: p?.url || null,
    title: p?.title || null,
    text: String(p?.markdown || p?.text || p?.content || "").slice(0, MAX_PAGE_CHARS) || null,
  })).filter((p) => p.text);
}

/** Count without pulling rows — the 1000-row select cap makes a length check a lie. */
async function countRows(supabase, table, filters) {
  try {
    let q = supabase.from(table).select("id", { count: "exact", head: true });
    for (const [col, val] of Object.entries(filters)) q = q.eq(col, val);
    const { count, error } = await q;
    return error ? 0 : (count || 0);
  } catch {
    return 0;
  }
}

export function createDiagnoseCampaignTool(context) {
  const { supabase, userId, conversationId, conversation, emitSSE } = context;

  /**
   * ⚠️ THIS TOOL IS THE LONGEST SILENCE IN THE PRODUCT, SO IT NARRATES ITSELF.
   *
   * A cold landing-page read alone is 17-35 seconds, and this runs four Meta calls
   * beside it. One static label for the whole stretch tells the owner nothing about
   * what is taking the time, and the alternative — the random phrase pool — cycles
   * roughly 160 phrases across a turn this long.
   *
   * ⚠️ OUR WORDS, AND ONLY FOR WORK THAT IS ACTUALLY STARTING. Each call sits
   * immediately before the thing it names, so the line is a true statement about what
   * is happening right now rather than a prediction of what might. Best-effort: a
   * non-chat caller passes no emitter and this does nothing.
   */
  const step = (label) => {
    try {
      if (typeof emitSSE === "function") emitSSE({ type: "thinking", step: label });
    } catch {}
  };

  return tool({
    description:
      "The strategist's read, delivered AFTER the budget is priced and BEFORE any angle is proposed. "
      + "Opens the user's landing page (and seeds the reuse window so the build does not pay to open it again), "
      + "resolves what their pixel actually records, does the cost arithmetic, and returns a refusal list "
      + "naming every field that is empty for this product. "
      + "Takes no arguments describing your read: you have not seen any of this yet, and everything factual "
      + "you say afterwards must trace to a key this returns. Call it once, at the start of the diagnosis turn.",
    inputSchema: z.object({
      daily_budget_cents: z.number().int().positive().optional()
        .describe("The daily budget the user agreed, in cents, if one is settled. Drives how many days this test needs before it can be read. Omit if no number is agreed yet."),
      /**
       * ⚠️ THE ONE THING THE TOOL CANNOT READ OFF STATE, because state lags the
       * conversation by a turn. See the mismatch guard in execute.
       */
      objective: z.enum(["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"])
        .describe("The objective this campaign is being built for, as of RIGHT NOW in the conversation. If the user changed it since the budget was priced, pass what they just said, not what was priced — this tool checks the two against each other and refuses rather than doing sales arithmetic on a leads campaign."),
      /**
       * ⚠️ THE OWNER'S OVERRIDE, AND THE ONLY WAY THE PICKER IS NOT DECORATIVE.
       * Set only when they have named which past campaign is the fair comparison.
       */
      baseline_campaign_id: z.string().optional()
        .describe("The Meta campaign id the user picked as the comparison for this plan, when they picked one. Omit unless they actually chose — never guess an id, and never pass one to justify a number you want."),
    }),
    execute: async ({ daily_budget_cents, objective, baseline_campaign_id }) => {
      if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });
      if (!conversationId) return JSON.stringify({ error: "No conversation in scope." });

      const meta = conversation?.metadata || {};
      const productId = meta.active_product_id || null;
      const pin = meta.economics_pin?.product_id === productId ? meta.economics_pin : null;

      if (!productId) {
        return JSON.stringify({
          error: "no_product",
          say: "There is no product in scope yet, so there is nothing to diagnose. Ask which product this campaign is for first.",
        });
      }
      if (!pin) {
        return JSON.stringify({
          error: "no_budget_yet",
          say: "The budget has not been priced for this product yet. Ground it with consult_budget_assessment first — the money line is the sharpest thing in this read and it does not exist without a projection.",
        });
      }

      /**
       * ⚠️ THE PIN LAGS THE CONVERSATION BY A TURN, AND THAT COST A WHOLE CAMPAIGN.
       *
       * Live 2026-09-10: the owner typed "leads" at 00:43:36. This tool ran four seconds
       * later against a pin still saying SALES — written during the budget beat and not
       * rewritten until the build eleven minutes on. Three defects followed from that
       * one stale value: the diagnosis did purchase arithmetic on a leads campaign and
       * recorded objective SALES; the ANGLES beat read the same pin, so `isLeads` was
       * false and it never asked where leads are captured; and the ad set was built with
       * optimization_event PURCHASE.
       *
       * Refusing is the only safe answer. Every number below this line — break-even, the
       * projection, the learning floor, days-to-read — is priced for the pinned
       * objective, so on a mismatch they are not approximations, they are the wrong
       * campaign's numbers. Re-pricing is one tool call and it is cheap.
       */
      const pinnedObjective = String(pin.objective || "").replace(/^OUTCOME_/, "").toUpperCase();
      if (pinnedObjective && pinnedObjective !== objective) {
        return JSON.stringify({
          error: "objective_changed",
          priced_for: pinnedObjective,
          now_building: objective,
          say: `The budget was priced for ${pinnedObjective} and you are building ${objective}. Every number I have — break-even, the projection, the learning floor — is for the wrong campaign. Call consult_budget_assessment again with objective "${objective}" and objective_origin "user_stated", then call this again. Do not deliver a diagnosis from the old numbers.`,
        });
      }

      /**
       * ⚠️ WHICH BUSINESS'S HISTORY ARE WE ABOUT TO READ?
       *
       * An owner with several ad accounts is usually running several businesses. Reading
       * the wrong one produces a diagnosis whose numbers are real, specific, and about
       * somebody else — the worst possible failure here, because nothing about it looks
       * wrong. Live 2026-09-10 garwing@blot.dev had two connected accounts, "Blot Ads
       * Manager" and "NextPlate Ad Account", and nothing on the planning path had ever
       * asked which one a campaign was for.
       *
       * The card already exists (AdAccountSelectionChoice) and the chat route already
       * remembers the answer on the conversation. The only thing missing was anything on
       * this path asking the question, so this asks it.
       */
      let resolvedAccount = null;
      if (context.metaAccessToken) {
        const account = await resolveAdAccount({
          supabase,
          userId,
          preferredAdAccountId: context.selectedAdAccountId || null,
        });
        resolvedAccount = account;
        if (account.needsChoice) {
          return JSON.stringify({
            prompt_for_choice: "ad_account_selection",
            accounts: account.accounts,
            display_text: "Which ad account is this campaign for?",
            // Keeps the plan on the rails when they tap. Without this the card's default
            // reply asks for a campaign list, which is a different conversation.
            reply_text: "Use {name} for this campaign.",
            say: "They have more than one ad account connected, so say which is which and ask. NUMBER THEM in your reply (1, 2, …) so they can answer with a digit as well as by tapping. One line, no preamble — then stop and wait. Do not diagnose anything until they answer, because the past results would be another business's.",
          });
        }
      }

      // ── the reads, in parallel; each keeps its own catch so one miss is not a turn ──
      /**
       * ## ⚠️ THE OWNER'S OWN PAST CAMPAIGNS, AND THIS TOOL COULD NOT SEE THEM
       *
       * On 2026-09-10 Blot asked "Have you run Blot ads before?", the owner answered
       * "i have not", and Blot replied "Good, first run. Benchmarks it is." At that
       * moment the account held a campaign named "Blot | Leads | Prospecting |
       * 2026-08" that had spent $345.47 for one lead and died in learning.
       *
       * It was not that Blot ignored the data. It genuinely did not have it: EVERY
       * Meta history loader sits behind `if (mode === "plan" || mode === "analyze")`
       * in loadContext, and the only caller with that mode is the build tool. So no
       * conversational beat could ever see past performance, the cache for this
       * conversation was written at 04:37:27 by the build, and the question was asked
       * at 04:28:54 — eight and a half minutes earlier, against an empty cache.
       * Meanwhile `first_campaign` was derived purely from `product_learnings`, which
       * only holds campaigns Blot itself ran, so it asserted "no past results" for an
       * owner whose entire history lives in Meta.
       *
       * ⚠️ IT RUNS HERE, IN THE SAME Promise.all, NOT BEFORE IT. This makes four Meta
       * API calls and latency is the owner's first complaint, so it goes concurrent
       * with the landing-page audit, which is the long pole on this turn anyway.
       *
       * ⚠️ AND IT READS THE ACCOUNT THEY JUST CHOSE. Passing the resolved id matters
       * more than it looks: an owner with several ad accounts is usually running
       * several businesses, and a diagnosis built on the wrong one is real, specific
       * and about somebody else.
       */
      /**
       * ⚠️ THROUGH THE SAME CACHED SECTION consult_business_model WRITES, so the four
       * Meta calls are paid once per six hours rather than once per beat that wants
       * history. The goal beat now reads this too, and it runs first — so on the normal
       * path this is a cache hit and the longest turn in the product gets shorter.
       */
      // Declared here rather than beside the relevance read below, because the history
      // load above is the first thing that can write to it.
      const cacheUpdates = {};
      const diagnosisCache = meta.strategist_cache || {};
      const pastAdSetsRead = resolvedAccount?.integration
        ? loadSection({
          cache: diagnosisCache,
          updates: cacheUpdates,
          section: "past_meta_ad_sets",
          ttlMs: TTL.past_meta_ad_sets,
          loader: () => loadPastMetaAdSets({
            supabase,
            userId,
            adAccountId: resolvedAccount.integration.ad_account_id,
          }),
        }).then((r) => r.data).catch(() => null)
        : Promise.resolve(null);

      step("Pulling your past results from Meta...");
      const [product, business, pixel, reviewCount, priorCount, pastAdSets] = await Promise.all([
        loadAuditProduct(supabase, userId, productId).catch(() => null),
        loadAuditBusiness(supabase, userId).catch(() => null),
        resolvePixelMappingNeed({
          supabase, userId, accessToken: context.metaAccessToken,
        }).catch(() => ({ state: null })),
        countRows(supabase, "product_reviews", { user_id: userId, product_id: productId }),
        countRows(supabase, "product_learnings", { user_id: userId, product_id: productId }),
        pastAdSetsRead,
      ]);

      // Economics come off the products row, not loadAuditProduct — that helper shapes
      // for the page brief and turns the order value into a SENTENCE, not a number.
      const { data: productRow } = await supabase
        .from("products")
        .select("id, title, product_url, price_cents, aov_cents, margin_percent, product_type")
        .eq("id", productId)
        .eq("user_id", userId)
        .maybeSingle();

      /**
       * ## ⚠️ WHICH OF THEIR PAST CAMPAIGNS THIS PLAN LEARNS FROM
       *
       * Until now: none of them, in the sense that mattered. The facts builder sorted
       * the raw account list by cost per result descending and spoke the top three, so
       * the campaign Blot planned from was by construction the most expensive failure
       * on the account — on 2026-09-11 a leads campaign that had spent $345 for one
       * conversion, which Blot then called "the last leads campaign you ran". A recency
       * claim about a selection made on cost.
       *
       * `relevanceMatcher` is the account's existing answer to this question: it weighs
       * past ad sets against what is being launched, tags what is portable, and tiers
       * the result on events × freshness. It was wired into the budget path and nothing
       * else. This is the diagnosis calling the same judge, so the read and the number
       * can no longer disagree about which history counts.
       *
       * ⚠️ FIRED HERE AND AWAITED AFTER THE PAGE READ, which is a 17-35 second cold
       * measurement. Concurrency is what makes this cost nothing in wall-clock on the
       * turn the owner is already waiting through. It is also cached by content hash,
       * so the budget beat's earlier run is often a free hit.
       */
      const relevanceRead = Array.isArray(pastAdSets) && pastAdSets.length
        ? relevanceMatcher({
          pastAdSets,
          newCampaignIntent: buildDiagnosisIntent({
            product: productRow,
            objective,
            industry: context.brandKit?.industry || context.businessProfile?.industry || null,
            nowIso: new Date().toISOString(),
          }),
          cache: diagnosisCache,
          cacheUpdates,
        }).catch((err) => {
          // A relevance miss must never fail the diagnosis. Without it the reliability
          // floor in selectPastEvidence still applies — it just does not get the
          // relevance test on top.
          console.warn("[diagnoseCampaign] relevance match failed (non-fatal):", err?.message || err);
          return null;
        })
        : Promise.resolve(null);

      // Same resolution order as checkPlanDestination, so the audit lands on the same
      // canonical URL and the build's own check reuses it instead of paying again.
      const rawUrl = productRow?.product_url
        || resolveBusinessHomepage(context.businessProfile, context.brandKit);
      const url = rawUrl ? normalizeWebUrl(rawUrl) : null;

      let audit = null;
      let auditRow = null;
      if (url && isWebUrl(url)) {
        // The long pole: a cold read measures a real page, which takes as long as it takes.
        step("Reading your landing page...");
        try {
          const res = await resolvePageAudit({
            supabase,
            userId,
            url,
            product: product || null,
            productId,
            business: business || null,
            objective: pin?.objective || null,
            meter: meterForLLM({ userId, supabase }, "page_audit"),
            situation: PAGE_SITUATIONS.PRE_LAUNCH,
            // The short wait. Nobody came here to look at a page — they came to plan a
            // campaign, and this read is on the critical path of a conversational turn.
            speedWait: ROUTINE_WAIT_MS,
          });
          audit = res?.audit || null;
          auditRow = res?.row || null;
        } catch (err) {
          console.warn("[diagnoseCampaign] page read failed (non-fatal):", err?.message || err);
        }
      }

      step("Deciding which of your past campaigns this one should be read against...");
      const pastRelevance = await relevanceRead;

      /**
       * ⚠️ NAME THE PRODUCT THEY LINKED IT TO, don't just say "a different product".
       *
       * When a past campaign is set aside because the owner linked it elsewhere, that
       * is the one exclusion reason that came from a HUMAN rather than a threshold —
       * so it is the one they can check in a second, if we say which product. "You
       * linked that one to the Fitpad" is a fact they can act on; "a different product"
       * is a shrug. One small query, and only for ids that actually appear.
       */
      const taggedIds = [...new Set((pastAdSets || [])
        .map((r) => r?.tagged_product_id)
        .filter((id) => id && id !== productId))];
      let taggedProductNames = null;
      if (taggedIds.length) {
        const { data: named } = await supabase
          .from("products")
          .select("id, title")
          .eq("user_id", userId)
          .in("id", taggedIds);
        taggedProductNames = new Map((named || []).map((p) => [p.id, p.title]));
      }

      step("Working out what this has to cost to work...");
      const nowIso = new Date().toISOString();
      const { facts, must_not_claim, first_campaign } = buildDiagnosisFacts({
        audit,
        auditCreatedAt: auditRow?.created_at || null,
        pin,
        pixelState: pixel?.state || null,
        product: productRow,
        reviewCount,
        priorCampaignCount: priorCount,
        // The owner's OWN Meta history for the account they chose, which nothing on
        // this path could reach until now. loadPastMetaAdSets returns a plain array
        // (up to 100 enriched ad sets) or null; buildDiagnosisFacts handles both.
        pastAdSets,
        pastRelevance,
        pinnedCampaignId: baseline_campaign_id || null,
        productId,
        taggedProductNames,
        dailyBudgetCents: daily_budget_cents || null,
        currency: context.adCurrency || "USD",
        nowIso,
      });

      const persisted = await persistDiagnosisFacts({
        supabase, userId, conversationId, conversation,
        productId,
        facts,
        mustNotClaim: must_not_claim,
        firstCampaign: first_campaign,
        proposedAtIso: nowIso,
        userTurnCount: countUserTurns(context.history),
      });

      /**
       * ⚠️ AND ONTO THE STRATEGY DOCUMENT, WHICH IS WHERE IT WILL EVENTUALLY LIVE ALONE.
       *
       * Both writes, for now. The legacy key still carries the rung's own clock — the
       * bounded hold, `proposed_at`, `bypassed_at` — which is beat bookkeeping rather
       * than strategy, and the document has no place for it. The document gets the
       * DECISION; the key keeps the lifecycle until the beat machinery moves too.
       *
       * Sequential, never concurrent: both are fresh-read-merge-write over the whole
       * metadata row touching different keys, so running them together means whichever
       * lands second silently drops the other's key.
       */
      await recordDiagnosisFacts({
        supabase, userId, conversationId, conversation,
        productId, facts, mustNotClaim: must_not_claim, firstCampaign: first_campaign,
        nowIso,
      }).catch(() => null);

      /**
       * ## ⚠️ THE OFFER THE PAGE ALREADY ADVERTISES, PUT ON THE RECORD
       *
       * The offer beat needs something real to open on. Asking an owner cold what
       * promotions they run is a form; reading it off their own promo bar and stating it
       * back is a fact about their business. See proposeOfferFromPage.
       *
       * ⚠️ ONLY WHILE NOTHING HAS ANSWERED IT. A re-diagnosis must not knock a settled
       * offer back to a proposal — the owner's decision outranks the page every time.
       *
       * ⚠️ SEQUENTIAL, like every other write on this row: fresh-read-merge-write over
       * the whole metadata object, so two of them in flight lose one key.
       */
      if (audit?.promotion && fieldStatus(
        readStrategyWithLegacy(conversation, { productId }), "offer",
      ) === STRATEGY_STATUS.UNSET) {
        await proposeOfferFromPage({
          supabase, userId, conversationId, conversation,
          productId, promotion: audit.promotion, nowIso,
        }).catch(() => null);
      }

      /**
       * ⚠️ AFTER the diagnosis write, never beside it. Both do fresh-read-merge-write
       * on the whole metadata row, touching different keys; run them concurrently and
       * whichever lands second silently drops the other's key.
       */
      if (Object.keys(cacheUpdates).length) {
        await persistCacheUpdates(supabase, conversationId, userId, cacheUpdates);
      }

      /**
       * ⚠️ THE PICKER TAP IS THE CLEAREST CONFIRMATION IN THE WHOLE FLOW, so it writes
       * the tag immediately rather than waiting for them to agree to the read as well.
       * They were shown their campaigns and asked which one this plan should be read
       * against; tapping one IS the answer to "which product was that campaign for".
       * Asking them again later, or re-guessing on the next campaign, would be asking
       * them to repeat themselves. Never overwrites an existing tag — see the helper.
       */
      let linked = null;
      if (baseline_campaign_id && productId) {
        const res = await tagCampaignsToProduct({
          supabase, userId, productId, metaCampaignIds: [baseline_campaign_id],
        });
        if (res.tagged.length) linked = res.names;
      }

      const past = facts.past_performance;
      /**
       * ⚠️ THE PICKER IS OFFERED, NEVER A GATE. The page read has already been paid for
       * by the time we know the history is ambiguous, so stopping the turn to ask would
       * throw away the expensive half of it and make the owner wait twice. The read
       * ships, the card rides along with it, and tapping it re-runs this tool against
       * the campaign they named.
       */
      const offerPicker = (past?.ask_which || past?.found_but_unused) && past?.candidates?.length > 1;

      return JSON.stringify({
        product: productRow?.title || null,
        facts,
        must_not_claim,
        first_campaign,
        ...(linked ? {
          linked_campaigns: linked,
          say_about_link: `You have linked ${linked.join(", ")} to this product on their account, so you will not have to work it out again. One short clause about it, not a sentence of its own, and tell them they can change it on the campaign if it is wrong.`,
        } : {}),
        ...(offerPicker ? {
          prompt_for_choice: "campaign_selection",
          campaigns: past.candidates,
          total_count: past.candidates.length,
          intent: CAMPAIGN_BASELINE_INTENT,
          /**
           * ⚠️ THE LABEL SAYS WHAT PICKING DOES, because the owner asked exactly that:
           * "if the user clicks one of these, does it actually change anything?" It does —
           * a pick overrides the reliability floor and forces that campaign to be the
           * baseline this plan is read against (see selectPastEvidence's isPick). A card
           * whose rows change the plan and whose label does not say so is a card nobody
           * can decide about.
           */
          display_text: past.found_but_unused
            ? "None of these had enough spend to steer by, so this plan is not using them. Pick one to use as the comparison anyway."
            : "Which of these should this plan be read against? The one you pick sets the cost per result everything else is measured from.",
          reply_text: "Read this plan against {name}.",
          /**
           * ## ⚠️ A CARD THAT APPEARS WITH NO INVITATION READS AS A BUG
           *
           * The picker rides along with the read, correctly — the page has already been
           * paid for and stopping the turn to ask would waste it. But nothing told Blot to
           * INTRODUCE it, so live 2026-09-12 two campaign rows appeared under a paragraph
           * that never mentioned them. The owner's note: "in the screenshot it shows a
           * campaign picker... why is it showing that right there?"
           *
           * ⚠️ AND THE REASON IS DIFFERENT IN THE TWO CASES. `found_but_unused` means Blot
           * looked at their history and deliberately used NONE of it, which is exactly the
           * thing the owner asked to always be told about. `ask_which` means it genuinely
           * cannot tell which one is comparable. Saying the wrong one is worse than saying
           * nothing.
           */
          say_about_picker: past.found_but_unused
            ? "ONE LINE INTRODUCING THE CARD BELOW YOUR READ, and it is the honest half of"
              + " what you just said: you found campaigns on their account and used none of"
              + " them in this plan, because they are too thin to steer by. Name why in a"
              + " clause, then say they can pick one to be read against anyway if they"
              + " disagree. Never let the card appear unannounced."
            : "ONE LINE INTRODUCING THE CARD BELOW YOUR READ: you cannot tell which of these"
              + " past campaigns this plan should be compared against, and picking the wrong"
              + " one would make every number after it about a different product. Ask them to"
              + " choose. Never let the card appear unannounced.",
        } : {}),
        // The owner's own site, for the awareness read. NOT for describing their buyer:
        // the only honest inference here is about what their COPY assumes, and that is
        // a claim about their page, which they can check.
        their_pages: slimScrapedPages(context.brandKit),
        no_page_read: !audit || audit.status !== "ok",
        /**
         * ⚠️ THE TOOL SAYS WHETHER THERE IS A PIXEL SENTENCE TO WRITE, NOT THE PROMPT.
         * An owner with no Meta account was pointed at a pixel card four times in
         * sixteen minutes; there was no card any of those times, and he stopped
         * replying. Only needs_mapping means a card is on screen.
         */
        may_mention_pixel: pixel?.state === "needs_mapping",
        recorded: persisted.persisted,
        ...(persisted.persisted ? {} : { warning: `Diagnosis not saved (${persisted.skipped}). Deliver the read, but expect to repeat it if they reply later.` }),
      });
    },
  });
}
