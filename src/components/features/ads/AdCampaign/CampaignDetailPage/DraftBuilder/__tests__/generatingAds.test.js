import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { generatingAdIndexes } from "../generatingAds";
import NodeMarker from "../NodeMarker";
import GeneratingBanner from "../../GeneratingBanner";

/**
 * Which ad rows spin while the batch builds, and that the row spinner is the
 * banner's spinner. Rendered with `react-dom/server` (no jsdom in this repo).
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

  it("uses the generating card's spinner, in the same 16px slot", () => {
    const row = spinnerClass(renderToStaticMarkup(h(NodeMarker, { generating: true })));
    const card = spinnerClass(renderToStaticMarkup(h(GeneratingBanner, { onCancel: () => {} })));
    expect(row).toBeTruthy();
    expect(row).toBe(card);
    expect(row).toContain("w-4");
    expect(row).toContain("h-4");
  });
});

describe("GeneratingBanner ring", () => {
  // Motion sets the gradient on the client, so the server markup can only prove
  // the ring layer is there and masked to an edge, not which colours it turns.
  it("puts a masked glow layer under the card, with the card painting above it", () => {
    const html = renderToStaticMarkup(h(GeneratingBanner, { onCancel: () => {} }));
    const ring = html.indexOf("mask-composite:exclude");
    const card = html.indexOf('class="relative flex');
    expect(ring, "no masked ring layer").toBeGreaterThan(-1);
    expect(card, "the card must be positioned to paint over the ring").toBeGreaterThan(ring);
    expect(html).toContain("Generating creatives");
  });
});
