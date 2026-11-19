import { describe, it, expect } from "vitest";
import { renderFormatMenu, compactFormatMenu, FORMAT_MENU } from "../formatSelectionPlaybook";

describe("formatSelectionPlaybook (Blot draws single images only, 2026-11-19)", () => {
  it("says there is no format decision, and offers no menu", () => {
    const text = renderFormatMenu();
    expect(text).toMatch(/every ad is a single image/i);
    expect(text).toMatch(/no format decision/i);
    expect(text).not.toMatch(/- Carousel:|- Video:|let them pick/i);
  });

  it("says what a carousel takes: the owner's own images, never cards Blot draws", () => {
    expect(FORMAT_MENU.carousel.requires).toMatch(/own images/);
    expect(FORMAT_MENU.carousel.requires).toMatch(/draws no carousel cards/);
  });

  it("compactFormatMenu returns labels only for the requested formats", () => {
    const g = compactFormatMenu(["image", "carousel"]);
    expect(g).toBe(`${FORMAT_MENU.image.label}, ${FORMAT_MENU.carousel.label}`);
  });
});
