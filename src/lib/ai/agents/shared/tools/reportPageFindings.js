/**
 * report_page_findings — after Blot has READ a page in chat, this is how it pins what it said to
 * the page itself, so the owner can be shown the spot instead of hunting for it.
 *
 * Why a second call rather than a second LLM pass: the alternative was re-reading the page with a
 * structured schema to extract findings, which costs another vision call AND can disagree with the
 * prose the owner just read. Two Blots, two verdicts, on one page. Here the SAME model that wrote
 * the analysis names its own findings, so the marks on the page and the words above them can never
 * contradict each other.
 *
 * Entirely optional. If Blot doesn't call it the owner still gets the full written read, and the
 * card simply offers the page with no marks on it. Nothing degrades to an error.
 *
 * Registered for both chat surfaces (general chat's inspect_website and the campaign analyst's
 * inspect_landing_page), because a page read is a page read.
 */

import { tool } from "ai";
import { z } from "zod";
import { PAGE_SECTION_CAP, normalizeViewport } from "@/services/analysis/onDemand/imageBytes";
import { signPagePass } from "@/services/analysis/onDemand/pagePass";
import { clampSentence } from "@/lib/ads/plan/checkPlanDestination";

const MAX_FINDINGS = 6;

export function createReportPageFindingsTool(ctx = {}) {
  return tool({
    description:
      // "Skip it if the page was fine" used to live here, contradicting the system prompt two
      // layers up, which asks for an empty array on a clean page. A model reading both weights the
      // description it can see from the call site, so a page that checked out often got no card at
      // all — the one outcome that leaves no other trace, silently missing.
      "Pin the findings from a page you just inspected onto the page itself, so the owner can SEE where each one is. Call this once, AFTER you have written your read of the page, using the same findings you just described — never different ones. Only for a page you actually opened with inspect_website or inspect_landing_page in this turn. A page that checked out still gets this call, with an empty findings array, so the owner can see the page you read. Skip it ONLY when you could not open the page.",
    inputSchema: z.object({
      url: z.string().describe("The page you inspected, exactly as you passed it to the inspect tool."),
      // No hard length caps. A tool input that violates one is REJECTED, not trimmed, so a
      // wordy-but-correct call meant no card at all — the same failure that made the pre-launch
      // check report "couldn't finish reading it" over three good findings. Length is guidance
      // here and a clamp in execute; see checkPlanDestination's schema note.
      verdict: z
        .string()
        .describe("One plain sentence summing up the page for the card's heading, under about 160 characters (e.g. 'The offer is strong but the price is three screens down')."),
      findings: z
        .array(
          z.object({
            issue: z.string().describe("What is wrong, citing what you actually saw. Aim for one sentence, under 200 characters."),
            fix: z.string().describe("The specific change the owner should make. This is the label drawn on their page, so keep it short and concrete — one sentence, under 200 characters."),
            severity: z.string().describe("'critical' if it stops the page working for these ads at all, else 'warn'."),
            viewport: z
              .string()
              .optional()
              .describe("'mobile' or 'desktop' — which capture you saw this on. The owner is shown that device's view, so it has to match where you actually saw it. Defaults to mobile."),
            section: z
              .number()
              .optional()
              .describe(`Which section of THAT device's run this is about (1 is what a visitor sees before scrolling, up to ${PAGE_SECTION_CAP}). Omit only if it applies to the whole page — a finding with a section gets drawn on that exact slice, which is the whole point.`),
          }),
        )
        .describe(`The findings you just described, worst-costing first, at most ${MAX_FINDINGS}. An empty array is right for a page that checked out.`),
    }),
    execute: async ({ url, verdict, findings }) => {
      // The pass is what lets the owner open this page in the viewer without the client ever
      // naming a URL. Signed for THIS owner and short-lived — see pagePass.js.
      const pass = signPagePass(url, ctx.userId);
      return {
        page_findings: {
          url,
          verdict: verdict ? clampSentence(verdict, 200) : null,
          pass,
          findings: (findings || []).slice(0, MAX_FINDINGS).map((f) => ({
            issue: clampSentence(f.issue),
            fix: clampSentence(f.fix),
            // Case-insensitive: models write "Critical" as often as "critical", and an exact
            // === silently downgraded every one of them to a warning.
            severity: /^critical$/i.test(String(f.severity || "").trim()) ? "critical" : "warn",
            viewport: normalizeViewport(f.viewport),
            section: Number.isFinite(f.section) && f.section >= 1 ? f.section : null,
          })),
        },
      };
    },
  });
}
