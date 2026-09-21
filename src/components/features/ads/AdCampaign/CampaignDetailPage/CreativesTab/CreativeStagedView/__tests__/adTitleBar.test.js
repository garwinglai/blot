import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import AdTitleBar from "../AdTitleBar";

const render = (creative, props = {}) =>
  renderToStaticMarkup(h(AdTitleBar, { creative, ...props }));

/**
 * ⚠️ THE THREE PANES TITLE THEMSELVES ALIKE. "Campaign" over its name, "Ad set 2"
 * over its name, "Ad 3" over its name — clicking down the tree should land on
 * the same kind of page each time.
 */
describe("AdTitleBar", () => {
  it("leads with which ad it is, and names it underneath", () => {
    const html = render({ ad_index: 0, angle: { label: "Time saved" }, metadata: { media_type: "image" } });
    expect(html).toContain(">Ad 1</h3>");
    expect(html).toMatch(/Time saved/);
  });

  it("counts from the ad's own index, not from one", () => {
    expect(render({ ad_index: 2, name_override: "Hero ad" })).toContain(">Ad 3</h3>");
  });

  // ⚠️ buildAdName FALLS BACK TO THE ORDINAL until the ad has an angle, so the
  // two lines would otherwise read "Ad 3" twice.
  it("says what is true instead of repeating itself on an unbuilt ad", () => {
    const html = render({ ad_index: 2 });
    expect(html).toContain(">Ad 3</h3>");
    expect(html).toContain("Not built yet");
    expect(html.match(/Ad 3/g)).toHaveLength(1);
  });

  it("keeps an owner's rename as the name", () => {
    expect(render({ ad_index: 0, name_override: "Hero ad" })).toContain("Hero ad");
  });
});
