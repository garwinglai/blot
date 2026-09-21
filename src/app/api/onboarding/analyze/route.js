/**
 * POST /api/onboarding/analyze — the pre-signup read, streamed.
 *
 * Two halves that do not wait for each other: the brand (crawl, analyse,
 * classify) and the landing page (measure how fast it loads). NDJSON so the
 * left-hand checklist ticks as each lands, and every milestone is also written to
 * the lead row so a refresh recovers instead of paying again.
 *
 * ⚠️ THE PAGE HALF USED TO BE A FULL AUDIT AND IT WAS THE ENTIRE WAIT. Measured
 * on nike.com, 2026-09-06: `timing page: 85112ms` against `timing total:
 * 85113ms` — the brand track had finished and was idle behind it. Two full-page
 * viewport scrapes and a premium vision call over fourteen tiles, producing
 * findings that toPublicAudit then stripped before the row reached the browser.
 * The full read happens after signup now. See readLeadPageSpeed for the rest.
 *
 * ⚠️ IT IS STILL THE MOST EXPENSIVE PUBLIC ENDPOINT IN THE APP, just less so:
 * four Firecrawl pages and three model calls for the brand read, plus a free
 * PageSpeed lookup that /identify and /prefetch have usually already made. Three
 * things stand between it and a bill: the per-IP limit on lead creation, the
 * global daily counter below, and the domain reuse check. Do not remove one
 * without replacing it.
 *
 * ⚠️ NO USAGE METER AND NO STORAGE, BOTH DELIBERATE. There is no account to
 * debit and no user folder to write screenshots into, so the panel renders from
 * Firecrawl's own screenshot links, which live for days — far longer than this
 * session — and the claim persists them properly once there is a user id to own
 * the folder.
 *
 * ⚠️ NO TEXT THE VISITOR TYPED REACHES A MODEL. The only untrusted input in this
 * whole flow is a URL, and it goes to Firecrawl behind isBlockedUrl, never into
 * a prompt. The onboarding conversation is scripted for exactly this reason —
 * see docs/ONBOARDING-FIRST-PLAN.md §3.
 */

import { isBlockedBot } from "@/lib/security/botGate";
import { analyzeBrandFromUrl } from "@/services/brand/analyzeBrandFromUrl";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { PUBLIC_SPEND_SOURCES } from "@/lib/billing/publicSpend";
import { hostOf } from "@/lib/utils/webUrl";
import { researchCompetitors } from "@/services/onboarding/competitorResearch";
import { readLeadPageSpeed } from "@/services/onboarding/readLeadPageSpeed";
import { checkDailyLimit, incrementUsage } from "@/lib/utils/rateLimit";
import { readLeadToken } from "@/lib/onboarding/leadToken";
import { findReusableAnalysis, getLead, updateLead } from "@/lib/onboarding/leadStore";
import { COMPETITOR_RESEARCH_ENABLED } from "@/lib/ads/research/competitorResearchEnabled";
import { LANDING_PAGE_ENABLED } from "@/lib/ads/landing/landingPageEnabled";
import { competitorStep, pageStep } from "@/lib/onboarding/progressFromLead";

// The brand crawl is four page fetches against somebody else's website followed
// by three model calls. Well clear of what it needs, and deliberately not
// trimmed to the new shape: a slow origin is the case this ceiling is for.
export const maxDuration = 300;

const json = (obj) => new TextEncoder().encode(JSON.stringify(obj) + "\n");

/**
 * The load time as a line the owner can read, or null.
 *
 * ⚠️ DEFENSIVE ON THE SHAPE, AND null IS A FINE ANSWER. `speed` is
 * pageSpeedCache's stored metrics spread flat, so the field path is a real
 * contract but not one this file owns. A shape it does not recognise drops the
 * fact and keeps the row, which is the correct failure for narration.
 *
 * Field data first, lab second — the same order lcpOf uses, and the right one:
 * a number from real Chrome visitors beats a number from a synthetic run.
 */
const speedFact = (audit) => {
  const lcp = audit?.speed?.field?.largest_contentful_paint_ms
    ?? audit?.speed?.lab?.largest_contentful_paint_ms
    ?? null;
  if (typeof lcp !== "number" || lcp <= 0) return null;
  return { key: "lcp", text: `Loads in ${(lcp / 1000).toFixed(1)}s on a phone` };
};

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
  if (await isBlockedBot(request, "onboarding/analyze")) {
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

      /**
       * The sub-list under each checklist row, accumulated HERE rather than on
       * the client.
       *
       * ⚠️ THE SERVER OWNS THE LIST BECAUSE useNDJSONStream REPLACES, IT DOES NOT
       * MERGE. Its progress reducer swaps the whole event for a step whenever a
       * new one arrives, so a client-side `facts` array would be wiped by the
       * next event on that row. Sending the full list every time makes replace
       * semantics correct — and the alternative, teaching a hook that four other
       * surfaces share to merge one field, is a much bigger blast radius for a
       * checklist.
       *
       * ⚠️ FACTS ARE ADDITIVE AND NEVER REPLACE `status`. The row's status line
       * is what Blot is DOING; a fact is something it FOUND. Collapsing them cost
       * the distinction the whole feature is for.
       */
      const facts = {};
      const sendStep = (step, detail = {}) => {
        const { fact, ...rest } = detail;
        if (fact?.key) {
          // ⚠️ UPSERT BY KEY, NEVER APPEND. A counting fact sends the same key
          // once per page that lands, and appending would stack "1 of 3 read",
          // "2 of 3 read", "3 of 3 read" as three lines the reader has to work
          // out are the same thing. Replacing in place is what makes the number
          // climb. Order is first-seen, so a row never jumps around under a
          // reader's eye as it updates.
          const list = facts[step] || [];
          const at = list.findIndex((f) => f.key === fact.key);
          facts[step] = at >= 0
            ? list.map((f, i) => (i === at ? fact : f))
            : [...list, fact];
        }
        send({ type: "progress", step, ...rest, facts: facts[step] || [] });
      };

      try {
        // ── Already done? A reload must not pay twice. ──
        /**
         * ⚠️ THE `lead.audit` HALF OF THIS TEST IS CONDITIONAL, AND FORGETTING
         * THAT WOULD COST REAL MONEY. With landing pages switched off nothing
         * ever writes `audit`, so an unconditional `&& lead.audit` is false on
         * every finished lead — and this branch is the only thing standing
         * between a reload and a second four-page crawl plus three model calls.
         * The guard has to ask for exactly the halves that actually run.
         */
        if (lead.brand && (!LANDING_PAGE_ENABLED || lead.audit)) {
          send({ type: "progress", step: "crawl", status: "Read your website", done: true });
          send({ type: "progress", step: "analysis", status: "Brand profile ready", done: true });
          send({ type: "progress", step: "industry", status: lead.brand?.analysis?.industry || "Industry ready", done: true });
          if (LANDING_PAGE_ENABLED) send({ type: "progress", ...pageStep(lead.audit) });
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
          if (LANDING_PAGE_ENABLED && reusable.audit) send({ type: "progress", ...pageStep(reusable.audit) });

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
          // Only if the checklist is drawing that row at all.
          if (LANDING_PAGE_ENABLED) send({ type: "progress", step: "page", status: "Queued", done: true });
          send({ type: "deferred", reason: "capacity" });
          send({ type: "result", ok: false, deferred: true });
          return close();
        }
        incrementUsage("onboarding_analyses");

        await updateLead(token, { stage: "analyzing" });

        /**
         * ⚠️ THE `business` BLOCK THAT USED TO BE HERE WENT WITH THE VISION CALL,
         * 2026-09-06, AND THE REASONING IS WORTH KEEPING. It handed the audit the
         * identity sentence the visitor had just confirmed, because a page read
         * that does not know whose business it is grades badly — live on blot.dev
         * it took a free-trial signup page for a checkout and said to put
         * $59/month on the first screen. Nothing pre-signup judges a page any
         * more, so there is nothing to tell. When the full audit is wired up
         * post-signup it needs that block again: `name` and `what_they_do` off
         * `lead.identity`, not off the brand read, so the two halves stay
         * concurrent.
         */

        // ⚠️ WRAPPED, NOT THREADED. runWithUsageMeter opens an AsyncLocalStorage
        // scope for the whole async subtree this call starts, so every Firecrawl
        // page and every LLM call inside analyzeBrandFromUrl records its cost —
        // without passing a meter through a dozen signatures. No userId in the
        // scope, so nothing can be debited: it only turns spend from invisible
        // into counted. Same pattern on the two calls below.
        const brandWork = runWithUsageMeter(
          { publicSource: PUBLIC_SPEND_SOURCES.ONBOARDING, action: "brand" },
          () => analyzeBrandFromUrl(url, {
            onProgress: (step, detail) => sendStep(step, detail),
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

        /**
         * ⚠️ THIS USED TO BE A FULL auditLandingPage CALL AND IT WAS THE ENTIRE
         * WAIT. Measured on nike.com: `timing page: 85112ms` against a
         * `timing total: 85113ms` — the brand track had finished and was sitting
         * idle behind it. Two full-page viewport scrapes, each pausing four
         * seconds for a cookie banner to show up so it could be dismissed, then a
         * premium vision call over fourteen tiles.
         *
         * ⚠️ AND toPublicAudit STRIPPED THE RESULT ON THE WAY OUT. `findings` is
         * the signup wall and never reaches the browser, so the most expensive
         * call in the flow ran in front of a stranger, at the moment they are
         * deciding whether this is real, to make something they were not allowed
         * to read. It still runs — in the app, once they have an account, where
         * nobody is watching a checklist.
         *
         * What is left is Google's own number, which this audience can check, and
         * which /identify and /prefetch have usually already measured. See
         * readLeadPageSpeed for the rest of the reasoning.
         *
         * ⚠️ NO METER SCOPE AND NO abortSignal ANY MORE, BOTH CORRECTLY. There is
         * no Firecrawl page and no model call left to count, and nothing here
         * spends anything a cancelled request would need to stop.
         */
        /**
         * ⚠️ IT LOOKS TWICE AND WAITS NEITHER TIME, WHICH IS THE ONLY SHAPE THAT
         * FITS. Measured on aloyoga.com: `readLeadPageSpeed in 20045ms
         * (measured: false)` — the full ROUTINE_WAIT_MS spent on nothing, and the
         * measurement then landed seconds AFTER the wait gave up, so the visitor
         * was told Google would not measure their page while the number sat in
         * the row. Twenty seconds bought a worse answer than zero would have.
         *
         * A longer wait is the obvious fix and it is the wrong one: it only works
         * while the brand crawl stays slower, so the number would silently become
         * the critical path the moment that crawl got faster. Waiting zero and
         * asking again at the end is correct at every speed. The first look
         * catches a URL somebody already measured today; the second collects
         * whatever the prime started at /prefetch has produced in the meantime,
         * which by then is the length of the whole brand crawl.
         *
         * ⚠️ THE STEP DOES NOT TICK ON AN EMPTY FIRST LOOK. Marking it done and
         * then quietly filling the number in later would put "Google couldn't
         * measure this one" on the checklist above a tab showing the measurement.
         * No `done` means the row keeps spinning, which is exactly what is
         * happening.
         */
        /**
         * ⚠️ SKIPPED ENTIRELY WHEN THE FEATURE IS OFF, NOT JUST HIDDEN — the same
         * rule as the competitor search above. The measurement's only consumer is
         * the "Your landing page" track and the "Page analysis" tab, and both are
         * gone while the switch is off, so running it would be a PageSpeed lookup
         * and two lead writes producing something nobody can open. See
         * landingPageEnabled.js.
         */
        if (LANDING_PAGE_ENABLED) sendStep("page", { status: "Measuring how fast your page loads" });
        const pageWork = !LANDING_PAGE_ENABLED
          ? Promise.resolve(null)
          : readLeadPageSpeed(url, { wait: 0 })
          .then(async (audit) => {
            if (!audit) {
              send({ type: "progress", step: "page", status: "Couldn't open that page", done: true, failed: true });
              return null;
            }
            await updateLead(token, { audit });
            if (audit.speed) sendStep("page", { ...pageStep(audit), fact: speedFact(audit) });
            return audit;
          })
          .catch((err) => {
            console.error("[onboarding/analyze] page failed:", err.message);
            send({ type: "progress", step: "page", status: "Couldn't open that page", done: true, failed: true });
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

        /**
         * ⚠️ TIMED PER TRACK, BECAUSE THE CHECKLIST NOW QUOTES A WAIT AND A
         * QUOTED WAIT HAS TO COME FROM SOMEWHERE. ANALYSIS_TIMING carries the
         * range the panel shows a visitor; these lines are what it is checked
         * against. Grep `[onboarding/analyze] timing` in the Vercel logs after a
         * batch of real signups and move the numbers if the tracks have drifted —
         * a stale estimate is worse than none, because it is a promise.
         *
         * Each track is timed from the same start, so they read as wall clock
         * from the visitor's first frame rather than as durations to add up.
         */
        const startedAt = Date.now();
        const timed = (work, label) => work.then((value) => {
          console.log(`[onboarding/analyze] timing ${label}: ${Date.now() - startedAt}ms`);
          return value;
        });

        const [brand, audit] = await Promise.all([
          timed(brandWork, "brand"),
          timed(pageWork, "page"),
          timed(competitorWork, "competitors"),
        ]);
        console.log(`[onboarding/analyze] timing total: ${Date.now() - startedAt}ms for ${url}`);

        /**
         * ⚠️ THE PAGE TAB BORROWS THE BRAND CRAWL'S SCREENSHOT, AND IT IS THE
         * ONLY REASON THAT TAB STILL SHOWS THE VISITOR THEIR OWN PAGE. Cutting
         * the pre-signup read back to a measurement also cut the two full-page
         * captures it was written from — and a stranger being handed a load time
         * and a locked list, by something that has never shown them it opened
         * their site, is a claim rather than a verdict (the reasoning is written
         * out in LeadPageShots).
         *
         * The brand crawl photographs the same homepage regardless, so this costs
         * nothing. It is a desktop viewport capture, which is why it goes into
         * `shot_sources.desktop` — LeadPageShots labels what it renders, and
         * putting a desktop render under "Your page on a phone" would be a small
         * lie on the one section whose whole job is being checkable.
         *
         * ⚠️ MERGED INTO THE `done` WRITE RATHER THAN ITS OWN. The two tracks
         * finish independently, so the screenshot only exists once both have
         * landed. A separate update here would be a second round trip for one
         * string on a row we are already writing.
         */
        /**
         * The second look at the speed, and it costs nothing. The measurement has
         * had the entire brand crawl to land in — sixty seconds on the run this
         * was written for — and `wait: 0` means we take whatever is stored and
         * never block on it. See the note where the first look is started.
         */
        let page = audit;
        if (audit && !audit.speed) {
          const again = await readLeadPageSpeed(url, { wait: 0 }).catch(() => null);
          if (again?.speed) page = { ...audit, speed: again.speed };
          sendStep("page", { ...pageStep(page), fact: speedFact(page) });
        }

        const shot = brand?.homepage_screenshot_url || null;
        const measured = page !== audit ? { audit: page } : {};
        const withShot = shot && page && !page.shot_sources?.desktop
          ? { audit: { ...page, shot_sources: { ...(page.shot_sources || {}), desktop: shot } } }
          : measured;

        // `done` even when one half failed. The visitor is waiting on a screen
        // that has to stop spinning, and a partial read is still a read — the
        // panel says which half is missing rather than the whole thing hanging.
        await updateLead(token, { stage: "done", ...withShot });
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
