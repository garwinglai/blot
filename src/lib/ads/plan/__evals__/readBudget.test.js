/**
 * Is 1100 output tokens enough for a structured read of a real page?
 *
 * The pre-launch check failed on nomohaus.com with "response did not match schema" — which is what
 * a TRUNCATED response looks like, because half a JSON object matches no schema. This runs the same
 * read at several budgets against a real page so the answer is measured rather than assumed.
 *
 *   EVAL_LIVE=1 EVAL_PAGE_URL=https://nomohaus.com npx vitest run src/lib/ads/plan/__evals__/readBudget.test.js
 */

import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../../.env.local") });

const LIVE = process.env.EVAL_LIVE === "1";
const TARGET = process.env.EVAL_PAGE_URL || "https://nomohaus.com";

const Schema = z.object({
  findings: z.array(z.object({
    issue: z.string().max(200),
    fix: z.string().max(200),
    severity: z.string(),
    viewport: z.string().optional(),
    section: z.number().optional(),
  })).max(3),
});

describe.skipIf(!LIVE)("how much room the read needs", () => {
  it("finds the budget where the schema stops failing", async () => {
    const { scrapeLandingPage } = await import("@/services/analysis/onDemand/landingPage");
    const { generateObjectWithFallback } = await import("@/lib/ai/core/router");
    const { buildPageAnalysisBrief, buildCampaignContextBlock, PAGE_SITUATIONS } =
      await import("@/services/analysis/onDemand/pageAnalysisBrief");

    const scraped = await scrapeLandingPage(TARGET);
    const tiles = scraped?.viewports?.mobile?.tiles || [];
    const campaign = { selling: "the product", objective: "SALES" };
    const images = tiles.flatMap((t, i) => [
      { type: "text", text: `PHONE section ${i + 1} of ${tiles.length}:` },
      { type: "image", image: t },
    ]);
    console.log(`\n  ${TARGET}: ${tiles.length} phone section(s), ${scraped.markdown.length} chars\n`);

    for (const maxTokens of [1100, 2000, 4000]) {
      const t0 = Date.now();
      try {
        const { object, usage } = await generateObjectWithFallback("premium", {
          schema: Schema,
          system: buildPageAnalysisBrief({ situation: PAGE_SITUATIONS.PRE_LAUNCH, campaign, hasVision: true, viewports: ["mobile"] }),
          messages: [{ role: "user", content: [
            { type: "text", text: `${buildCampaignContextBlock(campaign)}\n\n## THE DESTINATION PAGE (${TARGET})\n${scraped.markdown.slice(0, 6000)}` },
            ...images,
          ] }],
          maxTokens,
          unmetered: "eval",
        });
        console.log(`  maxTokens ${String(maxTokens).padStart(5)}: OK  ${((Date.now() - t0) / 1000).toFixed(1)}s`
          + `  out=${usage?.outputTokens ?? "?"}  findings=${object.findings.length}`);
        for (const f of object.findings) console.log(`      - [${f.severity}] §${f.section ?? "?"} ${f.issue}`);
      } catch (err) {
        console.log(`  maxTokens ${String(maxTokens).padStart(5)}: FAILED  ${((Date.now() - t0) / 1000).toFixed(1)}s  ${err.message}`);
        // The raw text is what proves truncation: valid JSON that simply stops.
        const raw = err.text ?? err.cause?.text ?? err.value;
        if (raw) {
          // WHICH rule did it break? "did not match schema" is the least useful half of the story;
          // the model returned complete JSON, so something in the shape is the actual problem.
          try {
            const parsed = JSON.parse(String(raw));
            console.log(`      returned ${parsed.findings?.length} finding(s)`);
            const r = Schema.safeParse(parsed);
            for (const issue of r.error?.issues || []) {
              console.log(`      VIOLATION at ${issue.path.join(".")}: ${issue.message}`);
            }
            for (const f of parsed.findings || []) {
              console.log(`        issue ${String(f.issue).length}ch, fix ${String(f.fix).length}ch,`
                + ` severity="${f.severity}", viewport="${f.viewport}", section=${JSON.stringify(f.section)}`);
            }
          } catch (e) {
            console.log(`      raw tail: …${String(raw).slice(-220)}`);
          }
        }
      }
    }
  }, 300000);
});
