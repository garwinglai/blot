import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement as h } from "react";
import AvatarTab from "../AvatarTab";
import BrandTab from "../BrandTab";
import VoiceTab from "../VoiceTab";
import { TABS } from "../BrandKitSection";

/**
 * The "avatar" tab is "What you sell" now. No jsdom here, so it renders through
 * react-dom/server and the assertions read the markup.
 */
const kit = (over = {}) => ({
  valueProps: ["Machine washable", "No socks needed"],
  updateValueProps: () => {},
  ...over,
});

const lockable = (locked_fields) => kit({
  lockedFields: locked_fields,
  toggleLock: () => {},
  toggleValuePropLock: () => {},
});

describe("the What you sell tab", () => {
  it("keeps the avatar key, so saved links still open it", () => {
    expect(TABS.find((t) => t.key === "avatar")?.label).toBe("Business Context");
  });

  it("renders every value prop with the limits on the input, and no tagline", () => {
    const html = renderToStaticMarkup(h(AvatarTab, { brandKit: kit() }));
    expect(html).not.toContain("Tagline");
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
    const html = renderToStaticMarkup(h(AvatarTab, { brandKit: kit({ valueProps: [] }) }));
    expect(html).toContain("0/8");
  });

  it("shows no locks when the kit cannot lock", () => {
    expect(renderToStaticMarkup(h(AvatarTab, { brandKit: kit() }))).not.toContain("aria-pressed");
  });

  it("puts a lock on the list and on each item, pressed where locked", () => {
    const html = renderToStaticMarkup(h(AvatarTab, {
      brandKit: lockable({ fields: [], value_props: ["Machine washable"] }),
    }));
    expect(html).toContain('aria-label="Lock What it does"');
    expect(html).toMatch(/aria-label="Unlock Machine washable"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*aria-label="Unlock Machine washable"/);
    expect(html).toContain('aria-label="Lock No socks needed"');
  });
});

describe("the Brand tab locks", () => {
  it("offers a lock beside each field a re-import overwrites", () => {
    const brandKit = { ...lockable({ fields: ["brand_colors"] }), colors: [], typography: [], voice: [], wordsToAvoid: [] };
    const html = renderToStaticMarkup(h(BrandTab, { brandKit }));
    for (const name of ["Logo", "Typography"]) {
      expect(html).toContain(`aria-label="Lock ${name}"`);
    }
    expect(html).toContain('aria-label="Unlock Colours"');
  });

  it("no longer carries Off-limits or Words to avoid, which moved to Business Context", () => {
    const brandKit = { ...lockable({ fields: [] }), colors: [], typography: [], voice: [], wordsToAvoid: ["cheap"], restrictedTopics: [{ topic: "Pricing" }] };
    expect(renderToStaticMarkup(h(BrandTab, { brandKit }))).not.toMatch(/Off-limits|Words to Avoid|cheap|Pricing/);
  });
});

describe("the Voice tab", () => {
  const voiceKit = (extra = {}) => ({ brandVoiceExamples: ["My line"], positioningNotes: "", restrictedTopics: [], ...extra });

  it("locks voice examples and positioning, never restricted topics", () => {
    const html = renderToStaticMarkup(h(VoiceTab, { brandKit: voiceKit({ lockedFields: { fields: ["positioning_notes"] }, toggleLock: () => {} }) }));
    expect(html).toContain('aria-label="Lock Voice examples"');
    expect(html).toContain('aria-label="Unlock Positioning"');
    expect(html).not.toMatch(/Lock Restricted|Lock Off-limits/);
  });

  it("shows no locks when the kit cannot lock", () => {
    expect(renderToStaticMarkup(h(VoiceTab, { brandKit: voiceKit() }))).not.toContain("aria-pressed");
  });
});
