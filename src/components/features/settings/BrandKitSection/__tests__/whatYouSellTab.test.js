import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement as h } from "react";
import AvatarTab from "../AvatarTab";
import { TABS } from "../BrandKitSection";

/**
 * The "avatar" tab is "What you sell" now. No jsdom here, so it renders through
 * react-dom/server and the assertions read the markup.
 */
const kit = (over = {}) => ({
  tagline: "Shoes made from wool",
  updateTagline: () => {},
  valueProps: ["Machine washable", "No socks needed"],
  updateValueProps: () => {},
  ...over,
});

describe("the What you sell tab", () => {
  it("keeps the avatar key, so saved links still open it", () => {
    expect(TABS.find((t) => t.key === "avatar")?.label).toBe("What you sell");
  });

  it("renders the tagline and every value prop, with the limits on the inputs", () => {
    const html = renderToStaticMarkup(h(AvatarTab, { brandKit: kit() }));
    expect(html).toContain("Tagline");
    expect(html).toContain('value="Shoes made from wool"');
    expect(html).toContain('maxLength="160"');
    expect(html).toContain("What it does");
    expect(html).toContain("Machine washable");
    expect(html).toContain("2/8");
  });

  it("no longer carries the buyer fields", () => {
    const html = renderToStaticMarkup(h(AvatarTab, { brandKit: kit() }));
    expect(html).not.toMatch(/Pain points|Use cases|Who they are|struggle/i);
  });

  it("renders empty without a guard when the scan found nothing", () => {
    const html = renderToStaticMarkup(h(AvatarTab, { brandKit: kit({ tagline: "", valueProps: [] }) }));
    expect(html).toContain("0/8");
  });
});
