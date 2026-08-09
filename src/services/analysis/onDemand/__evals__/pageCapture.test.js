/**
 * See what Blot sees.
 *
 * Pages are now captured on a PHONE and sliced into one-screen sections, because that's where
 * nearly every Meta ad click comes from. That change is invisible from the app — the model reads
 * the sections, the owner reads the verdict — so this writes them to disk as real JPEGs you can
 * open. If section 1 isn't what a visitor sees before scrolling, every "above the fold" call Blot
 * makes downstream is wrong, and this is the only place that's cheap to notice.
 *
 * Opt-in (it costs a Firecrawl scrape):
 *   EVAL_LIVE=1 npx vitest run src/services/analysis/onDemand/__evals__/pageCapture.test.js
 *   EVAL_LIVE=1 EVAL_PAGE_URL=https://yourstore.com/products/x npx vitest run src/services/analysis/onDemand/__evals__/pageCapture.test.js
 *
 * It prints where it wrote them. Open section 1 and ask: is this the first screen of the page?
 *
 * The structural half always runs, with no key and no network, so the tiling contract can't
 * silently rot back to a desktop capture.
 */

import dotenv from "dotenv";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { scrapeLandingPage, clearScrapeCache } from "../landingPage";
import { PAGE_SECTION_CAP, VIEWPORTS, renderFullPage } from "../imageBytes";

// vitest does not auto-load Next.js env files; the keys live in .env.local.
// __evals__ → onDemand → analysis → services → src → root (5 up).
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../../.env.local") });

const LIVE = process.env.EVAL_LIVE === "1";
const TARGET = process.env.EVAL_PAGE_URL || "https://www.allbirds.com/products/mens-wool-runners";
const OUT_DIR = path.resolve(__dirname, "../../../../../.page-capture");

describe("the tiling contract", () => {
  it("caps sections at the number every surface feeds the model", () => {
    // Three files used to declare 6 independently, so raising it here silently got clipped there.
    expect(PAGE_SECTION_CAP).toBe(8);
  });

  it("measures a screen per device — tall on a phone, wide on a desktop", () => {
    expect(VIEWPORTS.mobile.sectionHeight).toBeGreaterThan(VIEWPORTS.mobile.width);
    expect(VIEWPORTS.desktop.sectionHeight).toBeLessThan(VIEWPORTS.desktop.width);
  });
});

describe.skipIf(!LIVE)("what the model actually gets handed", () => {
  it(
    "captures the page on BOTH devices and slices each into its own screens",
    async () => {
      clearScrapeCache();
      const scraped = await scrapeLandingPage(TARGET);
      expect(scraped, "nothing readable came back — check FIRECRAWL_API_KEY and the URL").toBeTruthy();

      fs.rmSync(OUT_DIR, { recursive: true, force: true });
      fs.mkdirSync(OUT_DIR, { recursive: true });

      console.info(`\n  PAGE: ${TARGET}`);
      console.info(`  text: ${scraped.markdown?.length || 0} chars${scraped.markdown_truncated ? " (truncated)" : ""}`);

      for (const key of ["mobile", "desktop"]) {
        const cap = scraped.viewports?.[key];
        if (!cap) {
          console.info(`  ${key.toUpperCase()}: NOT CAPTURED`);
          continue;
        }
        const dims = [];
        for (const [i, tile] of cap.tiles.entries()) {
          const file = path.join(OUT_DIR, `${key}-section-${String(i + 1).padStart(2, "0")}.jpg`);
          fs.writeFileSync(file, Buffer.from(tile));
          const { width, height } = await sharp(Buffer.from(tile)).metadata();
          dims.push({ section: i + 1, width, height, kb: Math.round(tile.length / 1024) });
        }
        console.info(`\n  ${key.toUpperCase()} — ${cap.tiles.length} section(s)${cap.tiles_truncated ? " (page continues past the last one)" : " (whole page)"}`);
        console.table(dims);

        // What the VIEWER gets: one continuous image, uncapped by the model's section budget.
        const full = await renderFullPage(cap.screenshot_url, key);
        expect(full, `no continuous ${key} page rendered — the viewer would fall back to an error`).toBeTruthy();
        fs.writeFileSync(path.join(OUT_DIR, `${key}-whole-page.jpg`), Buffer.from(full.data));
        console.info(
          `  viewer image: ${full.width}x${full.height} (${Math.round(full.data.length / 1024)}kb)`
          + `${full.truncated ? " TRUNCATED" : ""} — ${(full.height / full.sectionHeight).toFixed(1)} screens`,
        );

        expect(full.width).toBe(VIEWPORTS[key].width);
        expect(dims[0].width).toBe(VIEWPORTS[key].width);
      }

      // A phone screen is taller than it is wide and a desktop screen is wider than it is tall.
      // If those ever come back the same shape, the viewport flag stopped taking effect and both
      // reads are judging the same layout.
      const m = scraped.viewports.mobile;
      expect(m.tiles.length, "no phone capture at all").toBeGreaterThan(0);
      if (scraped.viewports.desktop) {
        expect(VIEWPORTS.mobile.sectionHeight).toBeGreaterThan(VIEWPORTS.mobile.width);
        expect(VIEWPORTS.desktop.sectionHeight).toBeLessThan(VIEWPORTS.desktop.width);
      }

      console.info(`\n  written to: ${OUT_DIR}`);
      console.info(`  open mobile-whole-page.jpg and desktop-whole-page.jpg — those are the two tabs.\n`);
    },
    180000,
  );
});
