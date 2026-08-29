/**
 * analyze_landing_page — produce a page analysis the owner can OPEN, not just one Blot talks about.
 *
 * This exists because the campaign build reuses a page read for a week and says so: "I used the
 * analysis from four days ago, has anything changed?" Without this tool that question has no
 * answer Blot can act on. The owner says "yes, I rewrote the hero, read it again" and the best
 * Blot could do was open the page with inspect_website, describe it in prose, and leave the stale
 * analysis sitting behind the pill as the one thing that persists.
 *
 * ⚠️ HOW THIS DIFFERS FROM inspect_website, WHICH IS THE ONLY REASON TO HAVE BOTH:
 *   inspect_website LOOKS. It hands Blot the page's copy and its screenshots so Blot can answer a
 *   question about it in the reply, and it leaves nothing behind. Cheap, conversational, right for
 *   "what do you think of my homepage".
 *   analyze_landing_page JUDGES AND KEEPS. It runs the full read — both viewports, load speed, the
 *   page against the product record — and stores it as a row the owner opens from the pill, and
 *   that the next campaign build reuses instead of paying again.
 * A page the owner wants an OPINION on is the first. A page they are about to send paid traffic
 * at is the second.
 *
 * ⚠️ SAME ENGINE AS THE PANEL AND THE BUILD (pageAuditStore → auditLandingPage). A page cannot come
 * back "ready" from one surface and carrying three criticals from another, and that guarantee is
 * worth more than any per-surface tuning.
 */

import { tool } from "ai";
import { z } from "zod";
import { meterForLLM } from "@/lib/billing/credits";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { isWebUrl, normalizeWebUrl } from "@/services/analysis/onDemand/landingPage";
import {
  resolvePageAudit,
  loadAuditBusiness,
  loadAuditProduct,
  AUDIT_REUSE_WINDOW_MS,
} from "@/services/analysis/onDemand/pageAuditStore";
import { CHAT_WAIT_MS } from "@/services/analysis/pageSpeedCache";
import { getPlanLandingUrl } from "@/lib/ads/plan/planAccessors";

/**
 * How many findings ride back to the model.
 *
 * ⚠️ A BOUND, NOT AN EDIT. The whole read is stored and the owner opens all of it; this only keeps
 * a long tail of minor notes from crowding the turn's context. Findings arrive severity-sorted, so
 * a cut here can only ever drop the least costly ones.
 */
const FINDINGS_TO_MODEL = 8;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createAnalyzeLandingPageTool(ctx = {}) {
  return tool({
    description:
      "Run a full, SAVED analysis of a landing page: both phone and desktop, how fast it loads, and the page checked against the owner's own product record. Produces a report the owner opens from the \"View Page Analysis\" button, and that the next campaign build reuses instead of paying to read the page again. "
      + "Call it when the owner asks you to analyze, audit, or re-read their landing page, and ALWAYS when they say they have changed the page since the analysis you were working from. "
      + "For a page you only need to LOOK at to answer a question, use inspect_website instead — it is cheaper and leaves no report. "
      + "Omit the url to use the page this campaign points at.",
    inputSchema: z.object({
      url: z
        .string()
        .optional()
        .describe("The page to analyze. Omit to use the landing page of the campaign in this conversation."),
      reanalyze: z
        .boolean()
        .optional()
        .describe("True when the owner says the page has CHANGED since the last read, or explicitly asks you to read it again. This forces a fresh look and a fresh speed measurement instead of reusing a recent analysis. Leave false when they just want to see what you already found."),
      product_id: z
        .string()
        .optional()
        .describe("UUID of the product this page sells, when you know it (from an @-mention or consult_product_catalog). Blot reads the real price off the record so it can tell you when the page disagrees with it."),
    }),
    execute: async ({ url, reanalyze, product_id }) => {
      const { supabase, userId } = ctx;
      // Nothing to store against means nothing to open, which is the entire point of this tool as
      // opposed to inspect_website. Say so rather than doing an expensive read that vanishes.
      if (!supabase || !userId) {
        return { ok: false, reason: "I can't save a page analysis right now. Use inspect_website to look at the page instead." };
      }

      const raw = url || getPlanLandingUrl(ctx.plan?.plan_data) || null;
      if (!raw) {
        return { ok: false, reason: "I don't know which page to read. Ask the owner for the address of the page their ads point at." };
      }
      const target = normalizeWebUrl(raw);
      if (!isWebUrl(target)) {
        return { ok: false, url: target, reason: "That isn't a normal web address I can open — ask for a link to the page." };
      }

      const productId = product_id && UUID_RE.test(product_id)
        ? product_id
        : ctx.mentionScope?.activeProductId || null;
      const objective = ctx.plan?.plan_data?.objective || ctx.plan?.objective || null;

      try {
        // ⚠️ THE PRODUCT AND THE BUSINESS COME FROM THE RECORD, NEVER FROM THE MODEL'S MEMORY. The
        // value of the match check is catching "your record says $34.95, the page says $37.00", and
        // a price the model typed from recall would just agree with whichever it saw last.
        const [product, business] = await Promise.all([
          loadAuditProduct(supabase, userId, productId),
          loadAuditBusiness(supabase, userId),
        ]);

        const { audit, row, reused } = await resolvePageAudit({
          supabase,
          userId,
          url: target,
          product: product ? { ...product, ...(objective ? { objective } : {}) } : (objective ? { objective } : null),
          productId: product?.id || null,
          business,
          objective,
          meter: meterForLLM({ userId, supabase }, "page_audit"),
          // The owner asking for a re-read IS the instruction. Anything else may be served from the
          // analysis already on file, which is what makes asking cheap.
          reuse: !reanalyze,
          // Chat's wait, not the panel's: the owner is mid-conversation, not watching a progress
          // list, so a report with no speed number beats a reply that arrives half a minute late.
          speedWait: CHAT_WAIT_MS,
        });

        if (!audit || audit.status !== "ok") {
          return {
            ok: false,
            url: target,
            page_audit_id: row?.id || null,
            reason: audit?.error || "I couldn't read that page.",
          };
        }

        const findings = (audit.findings || []).slice(0, FINDINGS_TO_MODEL).map((f) => ({
          severity: f.severity,
          issue: f.issue,
          fix: f.fix,
          effort: f.effort,
        }));

        dogfoodLog(
          `[BLOT DOGFOOD] analyze_landing_page: ${reused ? "REUSED" : "FRESH"} read of ${target}`
            + ` — ${audit.verdict}, ${(audit.findings || []).length} finding(s), row ${row?.id || "NOT STORED"}`,
        );

        return {
          ok: true,
          url: target,
          // ⚠️ THE KEY THE CHAT RUNTIME WATCHES FOR. It is what puts the pill above the message box
          // and what the pill opens; a read stored under any other name is a report nobody finds.
          page_audit_id: row?.id || null,
          reused,
          reuse_window_days: AUDIT_REUSE_WINDOW_MS / 86400000,
          analyzed_at: row?.created_at || null,
          verdict: audit.verdict,
          page_type: audit.page_type,
          summary: audit.summary,
          working: audit.working || [],
          finding_count: (audit.findings || []).length,
          findings,
          note: row?.id
            ? `The full analysis is saved. The owner opens it with the "View Page Analysis" button above the message box, which shows each finding on the part of the page it is about.${
              // ⚠️ NOTHING CHECKS WHETHER THE PAGE MOVED ON. A content-hash probe was tried and
              // removed: a real store's text is not deterministic between reads. Say the age, ask
              // the owner, claim no check.
              reused
                ? " You did NOT read the page again — this is the analysis already on file, and nothing has confirmed the page is unchanged since. Say so, and offer to read it again."
                : ""
            }`
            : "The read went through but couldn't be saved, so there is nothing for the owner to open. Give them your read in the reply.",
        };
      } catch (err) {
        console.warn("[analyze_landing_page] failed:", err.message);
        return { ok: false, url: target, reason: "I couldn't finish reading that page. Try again in a moment." };
      }
    },
  });
}
