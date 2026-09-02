import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const read = (f) => readFileSync(join(process.cwd(), "src/components/ui/SelectPopover", f), "utf8");
const src = read("SelectPopover.jsx");
const hook = read("useAnchoredPopover.js");

/**
 * ⚠️ SOURCE-TEXT ASSERTIONS, BECAUSE THIS SUITE HAS NO DOM. The arithmetic that
 * can be tested properly lives in placement.js and is; what is left is the
 * wiring, and both halves of it fail INVISIBLY — an absolute list still renders,
 * it is just cut off, and a click-outside that does not know about the portal
 * still closes, it just eats the choice on the way. Neither throws.
 */
describe("the popover escapes its panel", () => {
  /**
   * ⚠️ EVERY SURFACE USING THIS SITS INSIDE A PANEL THAT CLIPS TWICE: the shell
   * is overflow-hidden and the content scrolls inside overflow-y-auto, so no
   * z-index can rescue an absolutely-positioned list. A control near the right
   * edge lost most of its rows.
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
   * ⚠️ THE OUTSIDE CHECK HAS TO KNOW ABOUT THE PORTAL. useClickOutside tests one
   * ref and the list is no longer inside it, so a mousedown on a row counted as
   * "outside": the popover unmounted before the click landed and choosing
   * anything did nothing at all.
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
   * ⚠️ A PORTAL DOES NOT HIDE WITH ITS OWN SURFACE. The Research panel keeps both
   * tabs mounted and toggles `display`, and the portal lives in <body> — so a
   * product list left open on one tab kept floating over the OTHER tab, an "Add a
   * product" button hovering over the Ad Library grid. Caught on screen. Only an
   * IntersectionObserver fires for a display:none ancestor.
   */
  it("closes itself when its anchor stops being visible", () => {
    expect(hook).toContain("new IntersectionObserver");
    expect(hook).toContain("if (!entry.isIntersecting) close();");
  });
});
