import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import BuilderNavTree from "../BuilderNavTree";
import BuilderFooter from "../BuilderFooter";

/**
 * The builder's left menu and its one footer action. Review is reached only
 * through the footer, so the two are asserted together.
 * Rendered with `react-dom/server` (no jsdom in this repo).
 */

const planData = { campaign_name: "Blot | Leads | Prospecting | 2026-09", ad_sets: [{ name: "Interest" }] };
const completeness = {
  campaign: { missing: [] },
  adSets: [{ index: 0, name: "Interest", missing: [] }],
  ads: [
    { adIndex: 0, adSetIndex: 0, name: "Agency-level, no retainer", missing: [] },
    { adIndex: 1, adSetIndex: 0, name: "You approve every ad", missing: [{ key: "asset", label: "Image" }] },
  ],
  ok: false,
};
const tree = (props = {}) =>
  renderToStaticMarkup(
    h(BuilderNavTree, { planData, completeness, node: { kind: "campaign" }, onSelect: () => {}, onAddMore: () => {}, ...props }),
  );

describe("BuilderNavTree", () => {
  it("has no Review row", () => {
    const html = tree({ node: { kind: "review" } });
    expect(html).not.toMatch(/>Review</);
    expect(html, "a row still claims to be the open section").not.toContain('aria-current="page"');
  });

  it("spins only the ads the batch still owes", () => {
    const html = tree({ generatingAds: new Set([1]) });
    expect(html.match(/aria-label="Building this ad"/g)).toHaveLength(1);
    expect(html).not.toContain("Missing fields required: Image");
    // ⚠️ THE OTHER AD IS FINISHED AND THEREFORE UNMARKED. A ready row draws
    // nothing (see NodeMarker) — it used to carry a green check, which every
    // finished row carried, so the mark never varied.
    expect(html).not.toContain('aria-label="Ready"');
  });

  it("shows the normal marks when nothing is building", () => {
    const html = tree();
    expect(html).not.toContain("Building this ad");
    expect(html).toContain("Missing fields required: Image");
  });

  it("draws Add as a full-width bordered plum button, and only when editable", () => {
    const add = tree().match(/<button[^>]*>(?:(?!<\/button>).)*Add<\/button>/)?.[0] || "";
    expect(add).toContain("border-plum/40");
    expect(add).toContain("w-full");
    expect(add).toContain("justify-center");
    expect(tree({ canEdit: false })).not.toMatch(/>Add</);
  });
});

const footer = (props = {}) => renderToStaticMarkup(h(BuilderFooter, { onReview: () => {}, onLaunch: () => {}, ...props }));

describe("BuilderFooter", () => {
  it("says Next: Review off the review section, and keeps the count and the lock", () => {
    const html = footer({ ready: false, missingCount: 2 });
    expect(html).toContain(">Next: Review</button>");
    expect(html).toContain("2 things left");
    expect(html).toMatch(/<button[^>]*\sdisabled=""/);
  });

  it("unlocks Review when the tree is ready", () => {
    expect(footer({ ready: true })).not.toMatch(/<button[^>]*\sdisabled=""/);
  });

  it("says Launch as Drafts in Meta on the review section", () => {
    const html = footer({ onReviewNode: true, ready: true, launchBlocked: true });
    expect(html).toContain("Launch as Drafts in Meta");
    expect(html).toContain("check the gates above");
    expect(html).toMatch(/<button[^>]*\sdisabled=""/);
  });
});
