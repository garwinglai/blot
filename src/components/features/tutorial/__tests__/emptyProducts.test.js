import { describe, it, expect, vi } from "vitest";

/**
 * The products step when the scrape genuinely found nothing: a real site with
 * no storefront API and no crawlable product links, and the route returns
 * 200 with `count: 0`. The step has to teach rather than apologise, since it
 * cannot advance until a product exists.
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
  /** Both rows still render: one opens the panel, the other completes the step. */
  it("still offers a way into the panel and a way to finish", () => {
    const markup = html();
    expect(markup).toContain("Open Products and add one");
    expect(markup).toContain("Add price, margin and type");
  });

  /** "View your products" is wrong in front of an empty panel. */
  it("does not offer to view products that do not exist", () => {
    expect(html()).not.toContain("View your products");
  });

  /** It asks for one product, not "your products", which reads as unknown work. */
  it("asks for a single product to test with", () => {
    expect(html()).toMatch(/add one by hand/i);
  });

  /** And for an image: every ad is generated from the product picture. */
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
 * The reveal chain puts the card on screen and stalls on array identity:
 * every step holds its card back until the prose reports finished, so a
 * typing effect keyed on the array reference never reports if the caller
 * builds a fresh array on each render (`tail` is spread from `after` and
 * `cta`). The effect has to key off content instead.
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
