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
    expect(html.match(/<circle /g)).toHaveLength(6);
  });
});

describe("tree markers", () => {
  it("draws ready as a small check with no filled disc", () => {
    for (const html of [
      renderToStaticMarkup(h(NodeMarker, { complete: true })),
      renderToStaticMarkup(h(SetupStatusMarker, { status: "ACTIVE" })),
    ]) {
      expect(html).toContain("h-3.5 w-3.5 text-sage-deep");
      expect(html).not.toContain("bg-sage");
      expect(html).not.toContain("text-white");
    }
  });

  // ⚠️ THE ASSERTION IS THE SLOT, NOT THE WHOLE CLASS ATTRIBUTE. What must never
  // change is the 16px box, because the label sits next to it and a resize on a
  // state swap makes the whole tree jump. Decoration inside that box — the
  // missing marker's apricot halo — is free, and pinning the exact string made a
  // background colour look like a layout regression.
  it("keeps every state in the same 16px slot, so a swap never moves the label", () => {
    const states = [{ complete: true }, { missing: [{ label: "Image" }] }, { loading: true }, {}];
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
