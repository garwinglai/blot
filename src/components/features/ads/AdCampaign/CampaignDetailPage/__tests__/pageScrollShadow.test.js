import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The campaign header deepens its shadow once content has slid underneath it. Which element
 * actually scrolls depends on the view: the panel's own container carries Meta's Data and
 * Blot's Analysis, while Setup and the draft builder each keep two of their own, because a
 * structure rail has to stay put while the pane beside it moves.
 *
 * ⚠️ THIS IS TESTED BECAUSE THE FAILURE IS SILENT. A header wired to one ref simply goes deaf
 * when the scrolling happens somewhere else — no error, no warning, just a shadow that never
 * appears. Both Setup and the Analysis tab shipped that way. `data-page-scroll` is the whole
 * contract: drop it from a scroller and that view quietly loses its shadow again.
 *
 * There is no jsdom here, and jsdom does not implement scrolling anyway, so this asserts the
 * contract where it lives — on the markup and on the listener that reads it.
 */

const DIR = join(import.meta.dirname, "..");
const read = (f) => readFileSync(join(DIR, f), "utf8");

// The opening tag of the <div> that carries `marker`, so an attribute is only credited to the
// element it is actually on.
function openingTag(src, marker) {
  const at = src.indexOf(marker);
  if (at === -1) return null;
  const start = src.lastIndexOf("<div", at);
  const end = src.indexOf(">", at);
  if (start === -1 || end === -1) return null;
  return src.slice(start, end);
}

const SCROLLERS = [
  ["CampaignDetailContent.jsx", "ref={scrollRef}", "the panel's own container"],
  ["SetupTab/SetupTab.jsx", "ref={railRef}", "Setup's structure rail"],
  ["SetupTab/SetupTab.jsx", "relative flex-1 min-w-0 min-h-0 overflow-y-auto", "Setup's pane"],
  ["DraftBuilder/DraftBuilder.jsx", "ref={railRef}", "the draft builder's structure rail"],
  ["DraftBuilder/DraftBuilder.jsx", "relative flex-1 min-w-0 min-h-0 overflow-y-auto", "the draft builder's pane"],
];

describe("page scroll shadow", () => {
  it.each(SCROLLERS)("%s: %s (%s) is marked data-page-scroll", (file, marker, _what) => {
    const tag = openingTag(read(file), marker);
    expect(tag, `no <div> carrying ${marker} in ${file}`).not.toBeNull();
    expect(tag).toContain("data-page-scroll");
  });

  it("the header listens in the capture phase, so it hears every one of them", () => {
    const src = read("CampaignDetailContent.jsx");
    // Scroll events do not bubble. A capture listener on the root is what makes one
    // listener enough; without `capture` this hears only the root's own scrolling.
    expect(src).toContain('addEventListener("scroll", recompute, { capture: true, passive: true })');
    expect(src).toContain('querySelectorAll("[data-page-scroll]")');
  });

  it("only page scrollers count, so a sideways-panning table cannot clear the shadow", () => {
    const src = read("CampaignDetailContent.jsx");
    // scrollTop, not scrollLeft: a wide table or chart sits at scrollTop 0 forever.
    expect(src).toContain("el.scrollTop > 4");
    expect(src).not.toContain("scrollLeft > 4");
  });
});
