import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { widthToFit } from "../useRailWidth";
import RailResizeHandle from "../RailResizeHandle";
import NodeMarker, { MARKER_SLOT } from "../NodeMarker";
import BuilderNavTree from "../BuilderNavTree";
import SetupStatusMarker from "../../SetupTab/SetupStatusMarker";

/**
 * The structure rail's chrome: how wide it opens, the handle that says it drags, and
 * the marks down its left edge. Rendered with `react-dom/server` (no jsdom here).
 */
describe("the rail's default width", () => {
  it("grows by exactly what the campaign name is cut short by", () => {
    // A 176px rail whose label box is 120px wide but whose text needs 214px.
    expect(widthToFit(176, 214, 120)).toBe(272);
  });

  it("leaves a rail alone when the name already fits, so a short name never shrinks it", () => {
    expect(widthToFit(176, 90, 120)).toBe(176);
  });

  it("stops at the maximum rather than eating the pane beside it", () => {
    expect(widthToFit(176, 900, 120)).toBe(360);
  });

  it("measures the campaign row, and only the campaign row", () => {
    const html = renderToStaticMarkup(h(BuilderNavTree, {
      planData: { campaign_name: "Blot | Traffic | Prospecting | 2026-08", ad_sets: [{ name: "Broad" }] },
      completeness: { campaign: { missing: [] }, adSets: [{ missing: [] }], ads: [] },
      node: { kind: "campaign" }, onSelect: () => {}, onAddMore: () => {},
    }));
    expect(html.match(/data-rail-fit="true"/g)).toHaveLength(1);
    expect(html).toMatch(/data-rail-fit="true">Blot \| Traffic \| Prospecting \| 2026-08</);
  });
});

describe("the resize handle", () => {
  it("is a labelled separator with a grip, not a bare line", () => {
    const html = renderToStaticMarkup(h(RailResizeHandle, { onPointerDown: () => {} }));
    expect(html).toContain('role="separator"');
    expect(html).toContain("cursor-col-resize");
    // ⚠️ A GRIP AT REST, NOT ONLY ON HOVER. The six-dot pill went for being the
    // loudest thing on a surface of hairlines, but something has to say the
    // divider moves — a bar that only appeared on hover would be a border to
    // anyone who never happened to sweep across it.
    expect(html).toContain("data-rail-grip");
    expect(html).not.toContain("<circle ");
  });
});

describe("tree markers", () => {
  /**
   * ⚠️ THE TWO TREES MARK READY DIFFERENTLY, AND THAT IS THE POINT. In the LIVE
   * tree the states vary — Active, Paused, Disapproved — so a check informs. In
   * the DRAFT tree every finished row is finished the same way, so a check on
   * each of them says nothing and spends the one colour the builder uses
   * nowhere else. Draft ready is silent; only what is missing is marked.
   */
  it("draws a live Active as a small check with no filled disc", () => {
    const html = renderToStaticMarkup(h(SetupStatusMarker, { status: "ACTIVE" }));
    expect(html).toContain("h-3.5 w-3.5 text-sage-deep");
    expect(html).not.toContain("bg-sage");
    expect(html).not.toContain("text-white");
  });

  it("leaves a ready draft row unmarked", () => {
    const html = renderToStaticMarkup(h(NodeMarker, {}));
    expect(html).not.toContain("sage");
    expect(html).not.toContain("svg");
    expect(html).toContain(MARKER_SLOT); // the slot stays, so labels do not move
  });

  // ⚠️ THE ASSERTION IS THE SLOT, NOT THE WHOLE CLASS ATTRIBUTE. What must never
  // change is the 16px box, because the label sits next to it and a resize on a
  // state swap makes the whole tree jump. Decoration inside that box — the
  // missing marker's apricot halo — is free, and pinning the exact string made a
  // background colour look like a layout regression.
  it("keeps every state in the same 16px slot, so a swap never moves the label", () => {
    const states = [{}, { missing: [{ label: "Image" }] }, { loading: true }];
    for (const props of states) {
      expect(renderToStaticMarkup(h(NodeMarker, props))).toContain(MARKER_SLOT);
    }
  });

  it("says a live status without an em dash", () => {
    const html = ["ACTIVE", "PAUSED", "DISAPPROVED", "PENDING_REVIEW"]
      .map((status) => renderToStaticMarkup(h(SetupStatusMarker, { status }))).join("");
    expect(html).not.toContain("—");
  });
});

/**
 * The rail reads as a tree because of these lines, so what they must never do is
 * lie: a line that runs past the last row says another row is below it.
 */
describe("tree guides", () => {
  const guidedTree = () => {
    const planData = {
      campaign_name: "Leads | Blot [by Blot]",
      campaigns: [{ ad_sets: [
        { ad_set_id_local: "a", name: "Ad set 1", targeting: { countries: ["US"] } },
        { ad_set_id_local: "b", name: "Ad set 2", targeting: { countries: ["US"] } },
      ] }],
    };
    const completeness = {
      campaign: { missing: [] },
      adSets: [{ index: 0, missing: [] }, { index: 1, missing: [] }],
      ads: [
        { adIndex: 0, adSetIndex: 0, name: "Time saved", missing: [] },
        { adIndex: 1, adSetIndex: 0, name: "Comparison", missing: [] },
        { adIndex: 2, adSetIndex: 1, name: "Objection", missing: [] },
      ],
    };
    return renderToStaticMarkup(h(BuilderNavTree, {
      planData, completeness, node: { kind: "campaign" }, onSelect: () => {}, onAddMore: () => {},
    }));
  };

  it("draws every guide in hairline, never a louder token", () => {
    const html = guidedTree();
    expect(html).toContain("bg-hairline");
    expect(html).not.toContain("bg-silver");
  });

  it("closes the line under the last child and runs it past the others", () => {
    // A closed line is the half-height one: the last ad set, plus the last ad
    // under each of the two sets.
    const closed = (guidedTree().match(/height:calc\(50% \+ 2px\)/g) || []).length;
    expect(closed).toBe(3);
  });

  // ⚠️ WITHOUT THIS THE TREE IS A SET OF FLOATING ELBOWS. A child can only draw
  // from its own top edge, so the parent row's lower half stays blank and the
  // first child hangs off nothing. The offset keeps the line clear of the name
  // it hangs from, instead of running out of the middle of it.
  it("hangs each parent's line below its own marker", () => {
    const html = guidedTree();
    const descenders = (html.match(/top:calc\(50% \+ 10px\);bottom:-2px/g) || []).length;
    expect(descenders).toBe(3); // the campaign, and each of the two ad sets
  });

  it("never puts a node in the browser title, which renders as [object Object]", () => {
    expect(guidedTree()).not.toContain("[object Object]");
  });

  // ⚠️ THE LINE HANGS FROM THE PARENT'S TEXT, NOT ITS PADDING. Aligned to the
  // row's padding instead, every guide sat 6px left of the first character and
  // every elbow stopped short of the name it points at.
  it("hangs each level from its parent's first character", () => {
    const html = guidedTree();
    expect(html).toContain("padding-left:24px"); // ad sets
    expect(html).toContain("padding-left:40px"); // ads
    expect(html).toContain("left:14px");  // the campaign's text, where its children hang
    expect(html).toContain("left:30px");  // an ad set's text, where its ads hang
  });
});
