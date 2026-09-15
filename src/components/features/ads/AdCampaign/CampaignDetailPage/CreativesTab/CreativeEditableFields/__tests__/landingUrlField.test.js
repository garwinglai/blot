import { describe, it, expect, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("../../InstantFormEditor", () => ({ default: () => null }));
const { default: LandingUrlField } = await import("../fields/LandingUrlField");

/**
 * The Destination field says when Meta needs a link (pageLinkRule), so the ad the builder
 * marks unfinished shows why when it's opened. Rendered with `react-dom/server` (no jsdom).
 */
const plan = (objective) => ({ objective, campaigns: [{ objective, ad_sets: [{}] }] });
const render = (props) => renderToStaticMarkup(h(LandingUrlField, { planId: "p", adIndex: 0, creative: { ad_index: 0 }, ...props }));

describe("LandingUrlField", () => {
  it("marks an empty link required on a sales campaign, and says why", () => {
    const html = render({ planData: plan("OUTCOME_SALES") });
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("can&#x27;t launch without a link");
  });

  it("shows only the ad's own link, and is quiet once it has one", () => {
    const html = render({ planData: plan("OUTCOME_SALES"), creative: { ad_index: 0, landing_url: "https://shop.com/kit" } });
    expect(html).not.toContain("aria-invalid");
    expect(html).toContain('value="https://shop.com/kit"');
  });

  it("is optional on an awareness campaign", () => {
    const html = render({ planData: plan("OUTCOME_AWARENESS") });
    expect(html).not.toContain("aria-invalid");
    expect(html).toContain("optional");
  });
});
