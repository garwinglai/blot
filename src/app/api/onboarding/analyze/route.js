/**
 * POST /api/onboarding/analyze — the pre-signup read, streamed.
 *
 * Two halves that do not wait for each other: the brand (crawl, analyse,
 * classify) and the landing page (scrape both viewports, measure speed, look at
 * it). NDJSON so the left-hand checklist ticks as each lands, and every
 * milestone is also written to the lead row so a refresh recovers instead of
 * paying again.
 *
 * ⚠️ THIS IS THE MOST EXPENSIVE PUBLIC ENDPOINT IN THE APP. Up to nine Firecrawl
 * pages, a PageSpeed run and four model calls, reachable by anyone who can type
 * a URL. Three things stand between it and a bill: the per-IP limit on lead
 * creation, the global daily counter below, and the domain reuse check. Do not
 * remove one without replacing it.
 *
 * ⚠️ NO USAGE METER AND NO STORAGE, BOTH DELIBERATE. There is no account to
 * debit and no user folder to write screenshots into. auditLandingPage with
 * `storage: null` keeps Firecrawl's own screenshot links, which live for days —
 * far longer than this session — and the claim persists them properly once
 * there is a user id to own the folder.
 *
 * ⚠️ NO TEXT THE VISITOR TYPED REACHES A MODEL. The only untrusted input in this
 * whole flow is a URL, and it goes to Firecrawl behind isBlockedUrl, never into
 * a prompt. The onboarding conversation is scripted for exactly this reason —
 * see docs/ONBOARDING-FIRST-PLAN.md §3.
 */

import { checkBotId } from "botid/server";
import { analyzeBrandFromUrl } from "@/services/brand/analyzeBrandFromUrl";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { PUBLIC_SPEND_SOURCES } from "@/lib/billing/publicSpend";
import { hostOf } from "@/lib/utils/webUrl";
import { researchCompetitors } from "@/services/onboarding/competitorResearch";
import { auditLandingPage } from "@/services/analysis/onDemand/auditLandingPage";
import { checkDailyLimit, incrementUsage } from "@/lib/utils/rateLimit";
import { readLeadToken } from "@/lib/onboarding/leadToken";
import { findReusableAnalysis, getLead, updateLead } from "@/lib/onboarding/leadStore";
import { COMPETITOR_RESEARCH_ENABLED } from "@/lib/ads/research/competitorResearchEnabled";
import { competitorStep } from "@/lib/onboarding/progressFromLead";

// A cold PageSpeed pass alone runs to 35s, on top of a multi-page crawl, two
// more scrapes and a vision call over both viewports.
export const maxDuration = 300;

const json = (obj) => new TextEncoder().encode(JSON.stringify(obj) + "\n");

/**
 * Search for competitors, store them, and report what happened.
 *
 * ⚠️ ONE FUNCTION BECAUSE THERE ARE TWO CALLERS AND THEY DRIFTED. The fresh
 * analysis ran this inline while the reuse branch did not run it at all, which
 * is how the second visitor to any site got a tab reporting "No competitor ads
 * found" for a search nobody had attempted. Two copies of a step that reports
 * its own progress will always drift; one cannot.
 *
 * ⚠️ THE STEP REPORTS WHETHER THE ROW WAS WRITTEN, NOT WHETHER THE SEARCH RAN.
 * These are different questions and conflating them cost a whole afternoon: with
 * the migration unapplied the search worked, found three brands, failed to store
 * them against a column that did not exist, and still reported "Found 3
 * competitors" and ticked. The panel then showed a disabled tab with no
 * explanation, because the only thing it can see is the stored row.
 */
async function runCompetitorStep({ token, url, lead, brand, send }) {
  send({ type: "progress", step: "competitors", status: "Looking up who else advertises here" });

  const competitors = await runWithUsageMeter(
    { publicSource: PUBLIC_SPEND_SOURCES.ONBOARDING, action: "competitors" },
    () => researchCompetitors({
      brand,
      businessName: lead.identity?.name || brand.analysis?.business_name,
      host: hostOf(url),
    }),
  );

  /**
   * ⚠️ AN EMPTY RESULT IS STORED TOO, AND THAT IS WHAT PUTS THE TAB ON SCREEN.
   * Writing nothing when the search found nobody left the panel unable to tell
   * "we looked and the category is quiet" from "this feature did not run", so it
   * showed a disabled tab and a warning triangle. The row now carries the terms
   * that were tried, which is the whole content of the empty tab.
   */
  const stored = competitors ? await updateLead(token, { competitors }) : null;
  const found = competitors?.brands?.length || 0;
  send(
    stored || !competitors
      ? { type: "progress", ...competitorStep(stored ? competitors : null) }
      : {
        type: "progress",
        step: "competitors",
        status: found ? "Found them, but could not save them" : "Could not save the search",
        done: true,
        failed: true,
      },
  );
  return stored ? competitors : null;
}

export async function POST(request) {
  /**
   * ⚠️ CHECKED HERE TOO, NOT ONLY ON LEAD CREATION. A lead token is a cookie,
   * and a cookie can be replayed — someone who got one row past the gate could
   * otherwise re-post here for a fresh crawl every time. Two cheap checks
   * around one expensive thing, same reasoning as the rate limit.
   */
  if ((await checkBotId()).isBot) {
    return new Response(JSON.stringify({ error: "Access denied." }), { status: 403 });
  }

  const token = readLeadToken(request);
  const lead = token ? await getLead(token) : null;

  if (!lead) {
    return new Response(JSON.stringify({ error: "No session." }), { status: 400 });
  }
  if (!lead.website_url) {
    return new Response(JSON.stringify({ error: "No website on this session." }), { status: 400 });
  }

  const url = lead.website_url;

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (event) => {
        if (closed) return;
        try {
          controller.enqueue(json(event));
        } catch {
          closed = true; // the visitor navigated away
        }
      };
      const close = () => {
        if (closed) return;
        closed = true;
        try { controller.close(); } catch { /* already gone */ }
      };

      try {
        // ── Already done? A reload must not pay twice. ──
        if (lead.brand && lead.audit) {
          send({ type: "progress", step: "crawl", status: "Read your website", done: true });
          send({ type: "progress", step: "analysis", status: "Brand profile ready", done: true });
          send({ type: "progress", step: "industry", status: lead.brand?.analysis?.industry || "Industry ready", done: true });
          send({ type: "progress", step: "page", status: "Landing page read", done: true });
          /**
           * ⚠️ EVERY STEP IN ANALYSIS_STEPS HAS TO APPEAR HERE. This replay was
           * written before the competitor step existed and never learned to send
           * it, so a reload left "Finding who else advertises here" pending
           * forever on a finished analysis. Adding a step to the checklist means
           * adding it to this list too — which is exactly why the panel now
           * prefers progressFromLead, where there is no second list to forget.
           */
          if (COMPETITOR_RESEARCH_ENABLED) {
            send({ type: "progress", ...competitorStep(lead.competitors) });
          }
          send({ type: "result", ok: true, cached: true });
          return close();
        }

        // ── Someone else read this same site recently. ──
        //
        // ⚠️ THE SAME JUDGEMENT AUDIT_REUSE_WINDOW_MS MAKES FOR OWNERS, and it is
        // about pages rather than about caching: a site is not rewritten daily,
        // and paying twice inside a week to learn the same thing about the same
        // URL is money better spent elsewhere. Unclaimed rows only — a claimed
        // one belongs to an account and is nobody else's to be handed.
        const reusable = await findReusableAnalysis(url);
        if (reusable?.brand) {
          await updateLead(token, {
            brand: reusable.brand,
            audit: reusable.audit || null,
            stage: reusable.audit ? "done" : "analyzing",
          });
          send({ type: "progress", step: "crawl", status: "Read your website", done: true });
          send({ type: "progress", step: "analysis", status: "Brand profile ready", done: true });
          send({ type: "progress", step: "industry", status: reusable.brand?.analysis?.industry || "Industry ready", done: true });
          if (reusable.audit) send({ type: "progress", step: "page", status: "Landing page read", done: true });

          /**
           * ⚠️ THE COMPETITOR HALF IS NOT REUSED BY DEFAULT AND FOR A WHILE IT WAS
           * NOT RUN EITHER, WHICH GAVE THE SECOND VISITOR TO ANY SITE AN EMPTY
           * TAB. This branch predates the competitor search: it copied the brand
           * and the audit, returned, and left `competitors` null with the stage
           * already done — so the checklist reported "No competitor ads found"
           * for a search that had never been attempted. Exactly the class of bug
           * progressFromLead was written to kill, one branch further up.
           *
           * ⚠️ COPIED WHEN THE CACHED ROW HAS ONE, RUN WHEN IT DOES NOT, RATHER
           * THAN ALWAYS SKIPPED. The reuse exists to avoid paying twice for the
           * same URL, and a stored competitor set is exactly that. But a row
           * written before this feature, or one whose search came back empty, has
           * nothing to hand over — and running the cheap half while still saving
           * the expensive one (nine crawl pages, PageSpeed, a vision call) is the
           * trade this whole branch is built on.
           */
          const cached = COMPETITOR_RESEARCH_ENABLED
            && (reusable.competitors?.brands?.length ? reusable.competitors : null);
          if (!COMPETITOR_RESEARCH_ENABLED) {
            // Nothing to copy and nothing to run; the checklist has no row for it.
          } else if (cached) {
            const stored = await updateLead(token, { competitors: cached });
            send(
              stored
                ? { type: "progress", ...competitorStep(cached) }
                : {
                  type: "progress",
                  step: "competitors",
                  status: "Found them, but could not save them",
                  done: true,
                  failed: true,
                },
            );
          } else {
            await runCompetitorStep({ token, url, lead, brand: reusable.brand, send });
          }

          await updateLead(token, { stage: "done" });
          send({ type: "result", ok: true, reused: true, reused_at: reusable.created_at });
          return close();
        }

        // ── The global backstop. ──
        //
        // Over the cap the flow still runs — the visitor keeps their place and
        // the conversation carries on — but the read is deferred until they have
        // an account, and the checklist says so rather than spinning forever.
        const cap = checkDailyLimit("onboarding_analyses");
        if (!cap.allowed) {
          console.warn(`[onboarding/analyze] daily cap reached (${cap.current}/${cap.limit})`);
          send({ type: "progress", step: "crawl", status: "Queued", done: true });
          send({ type: "progress", step: "analysis", status: "Queued", done: true });
          send({ type: "progress", step: "industry", status: "Queued", done: true });
          send({ type: "progress", step: "page", status: "Queued", done: true });
          send({ type: "deferred", reason: "capacity" });
          send({ type: "result", ok: false, deferred: true });
          return close();
        }
        incrementUsage("onboarding_analyses");

        await updateLead(token, { stage: "analyzing" });

        /**
         * What the audit is told about the business.
         *
         * ⚠️ IT MUST BE TOLD SOMETHING. The one surface whose whole job is
         * judging a page was, for a while, the only one that did not know whose
         * business it was — and on blot.dev that produced "put $59/month on the
         * first screen" for a free-trial signup page. Right for a checkout,
         * wrong here, and unknowable without the business.
         *
         * ⚠️ AND IT COMES FROM THE IDENTIFY STEP, NOT FROM THE BRAND READ, SO THE
         * TWO HALVES CAN RUN AT ONCE. Waiting for the crawl would serialise the
         * whole thing and roughly double the wait. What we hand over is the
         * sentence the visitor just confirmed as accurate, which is better
         * grounding than a machine-derived industry anyway.
         */
        const business = lead.identity
          ? {
              name: lead.identity.name || null,
              what_they_do: lead.identity.one_liner || null,
              industry: null,
              who_they_sell_to: null,
            }
          : null;

        // ⚠️ WRAPPED, NOT THREADED. runWithUsageMeter opens an AsyncLocalStorage
        // scope for the whole async subtree this call starts, so every Firecrawl
        // page and every LLM call inside analyzeBrandFromUrl records its cost —
        // without passing a meter through a dozen signatures. No userId in the
        // scope, so nothing can be debited: it only turns spend from invisible
        // into counted. Same pattern on the two calls below.
        const brandWork = runWithUsageMeter(
          { publicSource: PUBLIC_SPEND_SOURCES.ONBOARDING, action: "brand" },
          () => analyzeBrandFromUrl(url, {
            onProgress: (step, detail) => send({ type: "progress", step, ...detail }),
          }),
        )
          .then(async (brand) => {
            if (!brand) {
              send({ type: "progress", step: "analysis", status: "Couldn't read your site", done: true, failed: true });
              return null;
            }
            await updateLead(token, { brand });
            return brand;
          })
          .catch((err) => {
            console.error("[onboarding/analyze] brand failed:", err.message);
            send({ type: "progress", step: "analysis", status: "Couldn't read your site", done: true, failed: true });
            return null;
          });

        send({ type: "progress", step: "page", status: "Opening your landing page" });
        const pageWork = runWithUsageMeter(
          { publicSource: PUBLIC_SPEND_SOURCES.ONBOARDING, action: "page_audit" },
          () => auditLandingPage({
            url,
            product: null,
            business,
            objective: null,
            // ⚠️ Cancelling has to stop the spending, not just the waiting. Next
            // aborts this when the browser drops, which is what closing the tab
            // does — passed down to the vision call, the expensive half.
            abortSignal: request.signal,
            storage: null,
          }),
        )
          .then(async (audit) => {
            if (!audit) return null;
            await updateLead(token, { audit });
            send({
              type: "progress",
              step: "page",
              status: audit.status === "ok" ? "Landing page read" : "Couldn't read that page",
              done: true,
              failed: audit.status !== "ok",
            });
            return audit;
          })
          .catch((err) => {
            console.error("[onboarding/analyze] page failed:", err.message);
            send({ type: "progress", step: "page", status: "Couldn't read that page", done: true, failed: true });
            return null;
          });

        /**
         * ⚠️ CHAINED OFF THE BRAND READ, NOT RUN BESIDE IT, BECAUSE IT NEEDS THE
         * KEYWORD. The search has to be the business's own words for what they
         * sell, and only the brand read knows those. So this starts the moment
         * the brand lands and overlaps the page audit, which is still running —
         * the wait grows by however much the search outlasts the audit, usually
         * nothing.
         *
         * ⚠️ IT RESOLVES TO NULL ON EVERY FAILURE AND IS AWAITED WITH THE OTHERS.
         * A competitor search that dies must cost a tab, never the analysis the
         * visitor actually came for.
         */
        /**
         * ⚠️ SKIPPED ENTIRELY WHEN THE FEATURE IS OFF, NOT JUST HIDDEN. This is
         * the only unmetered paid search in the product — it runs for a stranger
         * with no account, before signup — so leaving it running behind a hidden
         * tab would spend real money on a report nobody can open. See
         * competitorResearchEnabled.js.
         */
        const competitorWork = COMPETITOR_RESEARCH_ENABLED
          ? brandWork.then((brand) => (
            brand ? runCompetitorStep({ token, url, lead, brand, send }) : null
          ))
          : Promise.resolve(null);

        const [brand, audit] = await Promise.all([brandWork, pageWork, competitorWork]);

        // `done` even when one half failed. The visitor is waiting on a screen
        // that has to stop spinning, and a partial read is still a read — the
        // panel says which half is missing rather than the whole thing hanging.
        await updateLead(token, { stage: "done" });
        send({ type: "result", ok: Boolean(brand || audit), brand: Boolean(brand), audit: Boolean(audit) });
      } catch (err) {
        console.error("[onboarding/analyze] failed:", err.message);
        send({ type: "error", error: "I couldn't finish reading your site. Try again in a moment." });
      } finally {
        close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
