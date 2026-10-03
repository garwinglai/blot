import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { generatingAdIndexes } from "../generatingAds";
import NodeMarker from "../NodeMarker";
import GeneratingStatus from "../../GeneratingStatus";
import BuilderFooter from "../BuilderFooter";

/**
 * Which ad rows spin while the batch builds, and that the row spinner is the
 * footer status's spinner. Rendered with `react-dom/server` (no jsdom in this repo).
 */

// What a bind writes: every required row at once.
const built = (ad_index) => ({
  ad_index,
  angle: { label: "Agency-level, no retainer" },
  asset_id: "5b1c2f0e-0000-4000-8000-000000000001",
  cta: "LEARN_MORE",
  copy: { primary_texts: [{ text: "Body" }], headlines: [{ text: "Head" }], descriptions: [] },
});
// What a seeded box looks like before its creative lands: angle only.
const seeded = (ad_index) => ({ ad_index, angle: { label: "You approve every ad" }, asset_id: null, cta: null });

describe("generatingAdIndexes", () => {
  it("is only the ads a build is for, when it is for some ads only", () => {
    expect([...generatingAdIndexes([built(0), seeded(1), seeded(2)], true, [2])]).toEqual([2]);
  });

  it("is every ad without a finished creative while the batch runs", () => {
    const set = generatingAdIndexes([built(0), seeded(1), seeded(2)], true);
    expect([...set].sort()).toEqual([1, 2]);
  });

  it("drops an ad the moment its creative lands, in any order", () => {
    expect([...generatingAdIndexes([seeded(0), built(1), seeded(2)], true)].sort()).toEqual([0, 2]);
  });

  it("is empty when nothing is building, whatever the boxes hold", () => {
    expect(generatingAdIndexes([seeded(0), seeded(1)], false).size).toBe(0);
    expect(generatingAdIndexes(null, true).size).toBe(0);
  });

  it("keys a box with no ad_index as 0, the way the tree rows do", () => {
    expect(generatingAdIndexes([{ angle: { label: "x" } }], true).has(0)).toBe(true);
  });
});

const spinnerClass = (html) =>
  html.match(/<span class="([^"]*animate-spin[^"]*)"/)?.[1].split(/\s+/).sort().join(" ");

describe("NodeMarker while an ad is building", () => {
  const missing = [{ key: "asset", label: "Image" }];

  it("shows a spinner in place of the missing-fields warning", () => {
    const html = renderToStaticMarkup(h(NodeMarker, { missing, generating: true }));
    expect(html).toContain('aria-label="Building this ad"');
    expect(html).not.toContain("Missing fields required");
  });

  it("goes back to its normal mark once the ad is not building", () => {
    const html = renderToStaticMarkup(h(NodeMarker, { missing, generating: false }));
    expect(html).toContain("Missing fields required: Image");
    expect(html).not.toContain("animate-spin");
  });

  it("spins like the panel's building rows, in the tree's 16px slot", () => {
    // Size apart, one spinner: the tree row and the panel row for the same ad must read as one thing.
    const look = (cls) => cls?.split(" ").filter((c) => !/^([wh]-|shrink-)/.test(c)).join(" ");
    const row = spinnerClass(renderToStaticMarkup(h(NodeMarker, { generating: true })));
    const panel = spinnerClass(renderToStaticMarkup(h(GeneratingStatus, { onCancel: () => {}, ads: [{ adIndex: 0, name: "A", done: false }] })));
    expect(row).toBeTruthy();
    expect(look(row)).toBe(look(panel)?.replace(" motion-reduce:animate-none", ""));
    expect(row).toContain("w-4");
    expect(row).toContain("h-4");
  });
});

describe("GeneratingStatus", () => {
  const html = (props = {}) => renderToStaticMarkup(h(GeneratingStatus, { onCancel: () => {}, ...props }));

  // Owner call 2026-10-01: a docked side panel, open on load, folding to a thin strip.
  it("opens expanded, with a toggle that folds it", () => {
    const out = html({ ads: [{ adIndex: 0, name: "Time saved", done: false }] });
    expect(out).toContain('aria-expanded="true"');
    expect(out).toContain('aria-label="Collapse"');
    expect(out).toContain("Time saved");
    expect(out).toContain("Generating creatives");
  });

  // ⚠️ THE REGRESSION: every floating spot it has had covered the page it reports on. It is
  // a column now, so nothing in it may be positioned over the pane.
  it("is a docked column, not a card floating over the page", () => {
    const out = html();
    expect(out).toContain("<aside");
    expect(out).not.toContain("bottom-full");
    // The only thing that reaches past the panel is the fold tab on its seam, 16px into the pane.
    const outside = out.match(/class="absolute[^"]*-left-[^"]*"/g) ?? [];
    expect(outside).toHaveLength(1);
    expect(outside[0]).toContain("-left-4");
  });

  it("folds from a tab on the glowing seam, not a button inside the panel", () => {
    const out = html();
    expect(out.match(/aria-label="Collapse"/g)).toHaveLength(1);
    expect(out).toMatch(/-left-4[^>]*>.*aria-label="Collapse"/s);
  });

  it("counts what has landed, because that is the only progress anything here knows", () => {
    expect(html({ done: 3, total: 4 })).toContain("3 of 4 ready");
  });

  it("shows a clock from the build's start and how long builds usually take", () => {
    const startedAt = new Date(Date.now() - 65_000).toISOString();
    const out = html({ done: 0, total: 2, startedAt, ads: [{ adIndex: 0, name: "A", done: false }] });
    expect(out).toContain("Usually 2 to 4 min");
    expect(out).toMatch(/1:0[5-6]/);
  });

  it("claims no count before the plan says how many ads there are", () => {
    expect(html({ done: 0, total: 0 })).not.toMatch(/\d+ of \d+/);
  });
});

describe("the footer while ads generate", () => {
  it("holds only the campaign's controls; the build status lives beside the pane", () => {
    const out = renderToStaticMarkup(h(BuilderFooter, { status: h("span", null, "Generating creatives\u2026"), onReview: () => {}, missingCount: 3 }));
    expect(out).toContain("3 things left");
    expect(out).not.toContain("Generating creatives");
  });
});

/**
 * ⚠️ OWNER CALL 2026-09-29: the pill lists every ad and ticks each as it lands, a finished one
 * opens from the list, and an unfinished ad's own page shows Blot working, with no counts.
 */
describe("the pill's checklist", () => {
  const ads = [{ adIndex: 0, name: "Ad one", done: true }, { adIndex: 1, name: "Ad two", done: false }];

  it("lists every ad, ticked when done, spinning while not", () => {
    const html = renderToStaticMarkup(h(GeneratingStatus, { onCancel: () => {}, done: 1, total: 2, ads, onGoToAd: () => {} }));
    expect(html).toContain("Ad one");
    expect(html).toContain("Ad two");
    expect(html).toContain(">done<");
    expect(html).toContain(">still building<");
    // Only the finished ad opens.
    expect(html.match(/title="Open /g)).toHaveLength(1);
    expect(html).toContain('title="Open Ad one"');
  });

  it("keeps the plain pill when there is no list", () => {
    expect(renderToStaticMarkup(h(GeneratingStatus, { onCancel: () => {} }))).not.toContain("Ads being built");
  });
});

describe("an ad still being made", () => {
  it("shows Blot working and no counts", async () => {
    const { default: AdLoadingPane } = await import("../../CreativesTab/CreativeStagedView/AdLoadingPane");
    const html = renderToStaticMarkup(h(AdLoadingPane));
    expect(html).toContain("Blot is making this ad");
    expect(html).not.toMatch(/\d+ of \d+/);
  });
});
