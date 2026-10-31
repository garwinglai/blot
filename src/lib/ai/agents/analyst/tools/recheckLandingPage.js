/**
 * page with action recheck — read the page AGAIN, keep the result, and say what moved.
 *
 * ⚠️ THIS IS THE TOOL THAT LETS A PAGE FIX BE FINISHED. Live on blot.dev: the owner clicked Next on
 * "Fix the page to capture leads", made the change, came back and said "i fixed it - can you
 * review" — and Blot answered "Hit Analyze in the card below", handing the job back to the person
 * who had just asked for it. The card stayed open, because nothing in chat could produce the new
 * read that would close it.
 *
 * `page with action read_ad_page` was already there and is not this. It hands the model a page to LOOK at
 * and leaves nothing behind: no row, no verdict, no findings, nothing the report or the panel or
 * the card can point at, and nothing to compare against. `page with action open_analyzer` is the other half of
 * the same gap — it hands the OWNER the panel, which is right when they are asking for a first read
 * and wrong when they have already done the work and want it checked.
 *
 * So this goes through `resolvePageAudit` with reuse OFF: the same engine as the panel, the campaign
 * build and the analyzer, storing a new `landing_page_audits` row. That row is what the report, the
 * card and the panel all move onto — and once Blot can see the new findings beside the old ones, it
 * can tell the owner what actually changed and complete the card with resolve_item with action ledger.
 *
 * ⚠️ IT DOES NOT DECIDE WHETHER THE FIX WORKED — the model does, from both lists.
 * The comparison returned here is only what can be counted without reading: the verdict, the counts,
 * the load time. A string-match diff over free-text findings would let "resolved" be claimed for a
 * finding that was merely reworded, and the owner would be told their page is fixed on the strength
 * of a fuzzy match. The findings themselves go back in full, both reads, and the model does the
 * comparing it is there to do.
 */

import { tool } from "ai";
import { z } from "zod";
import { resolvePageAudit, findRecentAudit, loadAuditBusiness, loadAuditProduct } from "@/services/analysis/onDemand/pageAuditStore";
import { isWebUrl, normalizeWebUrl } from "@/lib/utils/webUrl";
import { getPlanProduct, getPlanProductName, getPlanLandingUrl } from "@/lib/ads/plan/planAccessors";
import { resolveCampaignProduct } from "./campaignProduct";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";

/**
 * How far back to look for the read this one is being compared against.
 *
 * ⚠️ LONGER THAN THE REUSE WINDOW ON PURPOSE. Reuse asks "is this still true?" and seven days is
 * the honest answer. This asks "what did we last tell them?", and a card that has been open for
 * three weeks is exactly the one being closed here — finding no prior read would drop the whole
 * before/after and reduce this to an ordinary analysis.
 */
const COMPARE_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

/** The load time a decision rests on: what a phone arriving from an ad gets. */
function loadSeconds(speed) {
  const lcp =
    speed?.paid?.field?.largest_contentful_paint_ms
    ?? speed?.paid?.lab?.largest_contentful_paint_ms
    ?? speed?.direct?.field?.largest_contentful_paint_ms
    ?? speed?.direct?.lab?.largest_contentful_paint_ms;
  return Number.isFinite(lcp) ? Math.round(lcp / 100) / 10 : null;
}

/** One read, flattened to what the model needs to compare two of them. */
function summarize(audit) {
  if (!audit || audit.status !== "ok") return null;
  const findings = audit.findings || [];
  return {
    verdict: audit.verdict || null,
    summary: audit.summary || null,
    finding_count: findings.length,
    critical_count: findings.filter((f) => f.severity === "critical").length,
    findings: findings.map((f) => ({ action: f.action, issue: f.issue, fix: f.fix, severity: f.severity })),
    working: audit.working || [],
    load_seconds_on_phone: loadSeconds(audit.speed),
  };
}

export function createRecheckLandingPageTool(context = {}) {
  const planData = context.plan?.plan_data || context.plan || null;

  return tool({
    description:
      "Read the landing page AGAIN and keep the new read, so a page fix can be verified and checked off. "
      + "Use it when the owner says they have CHANGED the page (\"I fixed it\", \"I added the reviews\", \"try it now\") "
      + "or asks you to re-check a page you have already read. It stores a fresh analysis and returns it beside the "
      + "previous one so you can say exactly what moved. Do NOT use it for a first read of a page nobody has looked at "
      + "(that is page with action open_analyzer), and do not use it to answer a general question about a page you can already see.",
    inputSchema: z.object({
      url: z
        .string()
        .optional()
        .describe("The page to re-read. Use the address on the card you are working ('The page it is about'), or the ad's Link URL. Omit only when neither is in front of you and the plan's own destination should be used."),
      changed: z
        .string()
        .optional()
        .describe("What the owner says they changed, in their words (e.g. 'added a customer quote under the headline'). Recorded in the log so a re-read can be traced to the claim that prompted it."),
    }),
    execute: async ({ url, changed }) => {
      const { supabase, userId } = context;
      if (!supabase || !userId) return { ok: false, error: "no_session" };

      /**
       * Which products row the new read is filed under, and the page to open when the model had
       * none to pass.
       *
       * ⚠️ THE CAMPAIGN ROW IS THE FALLBACK THAT ACTUALLY FIRES. The first live recheck stored
       * `product_id: null` beside five earlier rows that all carried it — the turn had no mentioned
       * product and the campaign had no plan, so both of the other sources were empty while
       * `campaigns.product_id` sat there populated. A read filed under no product runs with no price
       * and no product name, which silently switches off the match check.
       */
      const linked = await resolveCampaignProduct(context);
      const productId = context.activeProductId || getPlanProduct(planData)?.id || linked.productId || null;

      const target = normalizeWebUrl(url || getPlanLandingUrl(planData) || linked.productUrl || "");
      if (!isWebUrl(target)) {
        return { ok: false, error: "no_url", message: "No page address to re-read. Ask the owner which page they changed." };
      }

      /**
       * ⚠️ READ THE PRIOR ROW BEFORE WRITING THE NEW ONE. `findRecentAudit` returns the newest
       * matching row, so running it afterwards would hand back the read that was just stored and
       * the before/after would compare a page against itself.
       */
      const previousRow = await findRecentAudit({
        supabase, userId, url: target, productId, maxAgeMs: COMPARE_WINDOW_MS,
      });

      const product = getPlanProduct(planData) || {};
      let result;
      try {
        result = await resolvePageAudit({
          supabase,
          userId,
          url: target,
          // The product record, so the price and offer checks still run. Loaded from the row when
          // the plan carries an id, exactly as the panel does — never read off the page itself.
          product: (await loadAuditProduct(supabase, userId, productId)) || {
            selling: getPlanProductName(planData) || product.name || null,
            what_it_is: product.type || product.description || null,
            price: product.price_cents != null ? `$${(product.price_cents / 100).toFixed(2)}` : null,
          },
          productId,
          business: await loadAuditBusiness(supabase, userId),
          objective: planData?.objective || null,
          meter: { userId, supabase, action: "analysis" },
          // The whole point. A reused read would hand back the findings the owner just fixed.
          reuse: false,
        });
      } catch (err) {
        console.warn("[page with action recheck] read failed:", String(target).slice(0, 80), err.message);
        return { ok: false, error: "read_failed", message: "Could not open that page just now." };
      }

      const current = summarize(result?.audit);
      if (!current) {
        // A dead or unreachable page IS the answer — and often the answer to "did your change
        // work". Returned as a result, never as a failure.
        return {
          ok: true,
          url: target,
          status: result?.audit?.status || "failed",
          error_detail: result?.audit?.error || null,
          audit_id: result?.row?.id || null,
        };
      }

      const previous = summarize(previousRow);
      dogfoodLog(
        `[BLOT DOGFOOD] page with action recheck: ${target}`
        + `${changed ? ` — owner says: "${String(changed).slice(0, 80)}"` : ""}`
        + ` — ${previous ? `was ${previous.verdict}/${previous.finding_count} findings, ` : "no prior read, "}`
        + `now ${current.verdict}/${current.finding_count} findings — row ${result.row?.id || "NOT STORED"}`,
      );

      return {
        ok: true,
        url: target,
        status: "ok",
        // What the report, the card and the panel all move onto.
        audit_id: result.row?.id || null,
        previous_read_at: previousRow?.created_at || null,
        previous,
        current,
        /**
         * Only what can be counted without reading. The findings themselves are above, both reads,
         * for the model to compare — see the file header.
         */
        movement: previous
          ? {
            verdict: previous.verdict === current.verdict ? "unchanged" : `${previous.verdict} → ${current.verdict}`,
            finding_count: `${previous.finding_count} → ${current.finding_count}`,
            critical_count: `${previous.critical_count} → ${current.critical_count}`,
            load_seconds_on_phone:
                previous.load_seconds_on_phone != null && current.load_seconds_on_phone != null
                  ? `${previous.load_seconds_on_phone}s → ${current.load_seconds_on_phone}s`
                  : null,
          }
          : null,
        note: previous
          ? "Compare the two findings lists yourself and tell the owner what actually changed. A finding missing from `current` is fixed; one still there is not, however it is worded now. If their change landed, complete the card with resolve_item with action ledger."
          : "There is no earlier read of this page to compare against, so report this as a first read rather than as a before/after.",
      };
    },
  });
}
