import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const read = (f) => readFileSync(join(process.cwd(), "src/components/ui/SelectPopover", f), "utf8");
const src = read("SelectPopover.jsx");
const hook = read("useAnchoredPopover.js");

/**
 * ⚠️ Source-text assertions, since this suite has no DOM. What's tested here is
 * the portal/click-outside wiring, and both fail invisibly if broken: an
 * absolute list still renders, just cut off, and a click-outside that doesn't
 * know about the portal still closes, it just eats the choice on the way.
 */
describe("the popover escapes its panel", () => {
  /**
   * Every surface using this sits inside a panel that clips twice (an
   * overflow-hidden shell around an overflow-y-auto scroll area), so no
   * z-index can rescue an absolutely-positioned list.
   */
  it("portals the list to the body rather than positioning it absolutely", () => {
    expect(src).toContain("createPortal(");
    expect(src).toContain("), document.body)}");
    // The trigger's chevron is still absolute; the LIST must not be.
    const list = src.slice(src.indexOf("createPortal("));
    expect(list).not.toContain("absolute");
    expect(list).toContain('className="fixed');
  });

  /**
   * ⚠️ The outside check has to know about the portal. useClickOutside tests one
   * ref, and the list is no longer inside it, so a mousedown on a row would
   * count as outside and unmount the popover before the click landed.
   */
  it("treats the portalled list as part of the control, not as outside it", () => {
    // Named in a comment there, so this checks for the CALL, not the word.
    expect(hook).not.toMatch(/^\s*useClickOutside\(/m);
    expect(hook).toContain("if (anchorRef.current?.contains(e.target)) return;");
    expect(hook).toContain("if (floatRef.current?.contains(e.target)) return;");
  });

  /** A portalled list inherits no position, so it must be measured and re-measured. */
  it("remeasures on scroll and resize, so the list follows its trigger", () => {
    expect(hook).toContain('window.addEventListener("scroll", measure, true)');
    expect(hook).toContain('window.addEventListener("resize", measure)');
  });

  /**
   * ⚠️ A portal does not hide with its own surface. A tabbed panel that keeps
   * both tabs mounted and toggles `display` would leave a list open on one tab
   * floating over the other, since the portal lives in <body>. Only an
   * IntersectionObserver fires for a display:none ancestor.
   */
  it("closes itself when its anchor stops being visible", () => {
    expect(hook).toContain("new IntersectionObserver");
    expect(hook).toContain("if (!entry.isIntersecting) close();");
  });
});
