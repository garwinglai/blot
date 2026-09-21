import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const BASE = "src/components/features/ads/AdCampaign/CampaignDetailPage";
const read = (p) => readFileSync(join(process.cwd(), BASE, p), "utf8");
const src = read("SettingsKit/InfoTip.jsx");

/**
 * ⚠️ Source-text assertions, since this suite has no DOM — and the failure this
 * guards is exactly the kind that renders fine and still fails: a note clipped
 * by its pane looks like a note, just with the right-hand half of every
 * sentence missing. Nothing throws, nothing logs, the help is simply unreadable.
 */
describe("the info note escapes the pane that would clip it", () => {
  it("portals to the body instead of positioning itself inside the field", () => {
    expect(src).toContain("createPortal(");
    expect(src).toContain("document.body");
    const note = src.slice(src.indexOf("createPortal("));
    // The "i" itself may be absolute; the NOTE must be fixed, or the pane's
    // overflow clips it however high the z-index goes.
    expect(note).toContain('position: "fixed"');
  });

  /**
   * The campaign, ad set and ad panes are one tabbed surface, and the note lives
   * in <body> once it is open — so the shared hook's IntersectionObserver is
   * what stops it floating over whichever tab you switch to.
   */
  it("uses the shared anchored-popover machinery rather than its own", () => {
    expect(src).toContain("useAnchoredPopover");
    expect(src).toContain("anchorRef");
    // Both halves count as inside the control, or a click on the note closes it.
    expect(src).toContain("floatRef");
  });

  it("clamps to the viewport and flips up when the room is below", () => {
    expect(src).toContain("window.innerWidth - W - EDGE");
    expect(src).toContain("window.innerHeight");
    expect(src).toMatch(/below/);
  });
});

describe("the optimize-text switch", () => {
  const field = read("CreativesTab/CreativeEditableFields/fields/TextPlacementField.jsx");

  /**
   * ⚠️ Four lines of Meta's prose plus a paragraph of Blot's reasoning made one
   * optional toggle the tallest thing on the ad. Both are still there, behind
   * the "i" — what must not come back is either of them rendered in the row.
   */
  it("keeps the explanation and Blot's reason behind the info icon", () => {
    const row = field.slice(field.indexOf("<FieldShell"));
    expect(row).not.toContain("resolved.reason");
    // Nothing in the row but the switch, its state, and the way back.
    expect(row).not.toMatch(/Meta may show|swap between fields/);
    expect(field).toContain("info={info}");
  });

  /**
   * The switch says on or off. It cannot say "Blot decides", so the way back
   * from an override has to be its own control — and without it an owner who
   * flips the switch once has overridden Blot's per-ad call forever.
   */
  it("still offers the way back once the owner has overridden it", () => {
    expect(field).toContain("Back to Blot");
    expect(field).toContain("save(null)");
  });
});
