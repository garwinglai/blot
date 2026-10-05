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
  // ⚠️ THE NAME IS THE HEADING, THE ORDINAL ITS LABEL. "Ad 1" is the same on every
  // campaign; the name is what tells two ads apart. See PaneHeader.
  it("labels which ad it is, and titles it with its name", () => {
    const html = render({ ad_index: 0, angle: { label: "Time saved" }, metadata: { media_type: "image" } });
    expect(html).toContain(">Ad 1</p>");
    expect(html).toMatch(/<h2[^>]*>[\s\S]*Time saved[\s\S]*<\/h2>/);
  });

  it("counts from the ad's own index, not from one", () => {
    expect(render({ ad_index: 2, name_override: "Hero ad" })).toContain(">Ad 3</p>");
  });

  // ⚠️ buildAdName FALLS BACK TO THE ORDINAL until the ad has an angle, so the
  // two lines would otherwise read "Ad 3" twice.
  it("titles an unbuilt ad by its ordinal once, with no stand-in text", () => {
    const html = render({ ad_index: 2 });
    expect(html).toMatch(/<h2[^>]*>[\s\S]*Ad 3[\s\S]*<\/h2>/);
    expect(html).not.toContain("Not built yet");
    expect(html.match(/Ad 3/g)).toHaveLength(1);
  });

  it("keeps an owner's rename as the name", () => {
    expect(render({ ad_index: 0, name_override: "Hero ad" })).toContain("Hero ad");
  });
});
