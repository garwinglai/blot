import { describe, it, expect, vi } from "vitest";

/**
 * The products step when the scrape genuinely found nothing.
 *
 * ⚠️ SEEN LIVE ON nintendo.com. It answers no storefront API and exposes no
 * crawlable product links, so the route returned 200 with `count: 0` and no
 * duplicates — a real site and a real empty result, which is the one case that
 * IS worth reporting. The step then has to teach rather than apologise, because
 * it cannot advance until a product exists.
 */
vi.mock("@/contexts/TutorialContext", () => ({
  useTutorial: () => ({
    signals: { hasProducts: false, hasProductDetails: false },
    active: true,
    progress: { done: { site_scan: "2026-09-10T00:00:00Z" }, skipped: {} },
    recheckingProducts: false,
    jobFailures: { products: "empty" },
    tasks: {},
    markDone: () => {},
    markTask: () => {},
    highlight: new Set(),
  }),
}));
vi.mock("@/contexts/WorkspaceContext", () => ({
  useWorkspace: () => ({ openPanel: () => {} }),
}));

import { readFileSync } from "fs";
import { join } from "path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TutorialStepBlock from "../TutorialStepBlock";

const html = () => renderToStaticMarkup(createElement(TutorialStepBlock, { stepId: "products" }));

describe("when no products could be pulled", () => {
  /**
   * ⚠️ BOTH ROWS STILL RENDER, AND THIS IS THE REGRESSION GUARD. The step is
   * unfinishable without them: one opens the panel, the other is the only thing
   * that can complete the step. A branch that overrides copy must never drop the
   * card with it.
   */
  it("still offers a way into the panel and a way to finish", () => {
    const markup = html();
    expect(markup).toContain("Open Products and add one");
    expect(markup).toContain("Add price, margin and type");
  });

  /**
   * ⚠️ "View your products" IS WRONG IN FRONT OF AN EMPTY PANEL, and that is what
   * made the row read as a missing instruction rather than a wrong one. The label
   * has to match what there is to do.
   */
  it("does not offer to view products that do not exist", () => {
    expect(html()).not.toContain("View your products");
  });

  /**
   * ⚠️ IT ASKS FOR ONE. "Add your products" in front of somebody who has just
   * been told the automatic way failed reads as a chore of unknown size, and one
   * is enough to finish the walkthrough and to build an ad from.
   */
  it("asks for a single product to test with", () => {
    expect(html()).toMatch(/add one by hand/i);
  });

  /**
   * ⚠️ AND FOR AN IMAGE, which the scraped path supplies for free and the manual
   * path does not. Every ad is generated from the product picture, so a
   * hand-added product without one is invisible to the half of the product the
   * next step is about.
   */
  it("asks for an image and says what it is for", () => {
    const markup = html();
    expect(markup).toMatch(/add an image/i);
    expect(markup).toMatch(/generate ads/i);
  });

  it("still explains the fields it needs", () => {
    const markup = html();
    for (const field of ["Price", "Margin", "Type"]) {
      expect(markup, field).toContain(field);
    }
  });
});

/**
 * ⚠️ THE REVEAL CHAIN IS WHAT PUTS THE CARD ON SCREEN, and it stalls on array
 * identity. Every step holds its card back until the prose reports finished, so
 * a typing effect that restarts on each render never reports, and the step
 * renders its whole script with no way to act on it. Seen live on the
 * empty-products branch: all four lines, all four bullets and the closing line
 * on screen, and neither task row.
 *
 * The callers build these lists inline (`tail` is spread from `after` and `cta`
 * on every render), so the reference is new every time even when the words are
 * identical. This is the same bug /start hit when SWR handed back a fresh array
 * on each revalidation.
 */
describe("the reveal chain", () => {
  const read = (rel) =>
    readFileSync(join(process.cwd(), "src/components/features/tutorial", rel), "utf8");

  it("times the typing off the content, not the array", () => {
    const src = read("TypewriterLines.jsx");
    expect(src).toContain('const signature = lines.join(');
    expect(src).toMatch(/\}, \[instant, shown, total, signature\]\);/);
    expect(src).not.toMatch(/\}, \[instant, shown, total, lines\]\);/);
  });

  it("staggers the bullets off the count, not the array", () => {
    expect(read("TutorialBullets.jsx")).toMatch(/\}, \[shown, items\.length\]\);/);
  });
});
