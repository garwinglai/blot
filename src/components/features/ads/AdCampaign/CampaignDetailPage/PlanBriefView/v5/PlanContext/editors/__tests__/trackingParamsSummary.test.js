import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TrackingParamsSummary from "../TrackingParamsSummary";

const render = (props) => renderToStaticMarkup(h(TrackingParamsSummary, props));

/**
 * The legend under the ad's "URL parameters" row. Loose on the page it read as
 * stray body text; contained, it has to stay a legend — a labelled, aligned,
 * read-only block — and it has to stop claiming things about the plan that the
 * control six pixels above it contradicts.
 */
describe("the URL parameters legend", () => {
  it("names itself, so the rows read as a key rather than as more settings", () => {
    const html = render({ planData: {}, campaignName: "Leads | Blot [by Blot]" });
    expect(html).toContain("What each one carries");
    // Contained and recessed. `card` would make it look like an input.
    expect(html).toContain("bg-sand");
  });

  it("gives the values one edge to scan down", () => {
    const html = render({ planData: {}, campaignName: null });
    // Keys in their own column, `=` on that column's right edge: a rail.
    expect(html).toContain("grid-cols-[minmax(0,max-content)_minmax(0,1fr)]");
  });

  it("writes Meta's macros out in words", () => {
    const html = render({ planData: {}, campaignName: "Leads | Blot [by Blot]" });
    expect(html).toContain("Leads | Blot [by Blot]");
    expect(html).toContain("this ad&#x27;s Meta id");
    expect(html).toContain("where the ad was seen");
    expect(html).toContain("which app it was seen in");
    // The literal macro is what looks like a bug to a reader.
    expect(html).not.toContain("{{ad.id}}");
    expect(html).not.toContain("{{placement}}");
  });

  /**
   * ⚠️ THE OLD FOOTNOTE WAS FALSE ON EVERY DRAFT. It read "Set when the campaign
   * launched. Locked now that it is live." on a plan still in Planning, whose
   * editor opened on click. What IS true on every plan is the fan-out.
   */
  it("does not claim the campaign is live or the field locked", () => {
    const html = render({ planData: {}, campaignName: null });
    expect(html).not.toContain("Locked");
    expect(html).toContain("Every ad in this campaign carries this same set.");
  });

  // An empty stored list falls back to Blot's defaults, so the only way to
  // reach zero rows is a saved template whose keys were all cleared. It must
  // render nothing rather than a labelled, empty box.
  it("renders nothing rather than an empty box when there are no parameters", () => {
    const planData = { tracking: { url_params: [{ key: "  ", value: "meta" }] } };
    expect(render({ planData, campaignName: null })).toBe("");
  });
});
