/**
 * The unified non-blocking half of the pre-launch answer.
 *
 * One builder, called when Review opens, so the pixel and Instagram checks run
 * before Launch rather than after, and the landing-page result reflects the
 * page the ads currently point at rather than a stale plan-build read.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const getPixelEventBreakdown = vi.fn();

vi.mock("@/services/meta/pixelStats", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, getPixelEventBreakdown: (...a) => getPixelEventBreakdown(...a) };
});

const { buildPreLaunchAdvisories } = await import("../preLaunchAdvisories");

// A plan whose Instagram resolves cleanly, so IG never pollutes the other assertions.
const integration = { access_token: "tok", metadata: { instagram_id: "ig_1", page_id: "page_1" } };
// `objective` is load-bearing: toMetaObjective defaults a missing one to OUTCOME_LEADS, which
// would have the pixel check look for LEAD events on what is meant to be a sales campaign.
const plan = (over = {}) => ({
  objective: "SALES",
  product_focus: { landing_url: "https://shop.com/serum" },
  ...over,
});
const run = (planData, opts = {}) =>
  buildPreLaunchAdvisories({ planData, integration, pixelId: "px_1", ...opts });

const ids = (list) => list.map((x) => x.id);

beforeEach(() => {
  getPixelEventBreakdown.mockReset();
  getPixelEventBreakdown.mockResolvedValue({ PAGEVIEW: 100, PURCHASE: 5 });
});

describe("the pixel blind spot, now surfaced at Review instead of after Launch", () => {
  it("advises when the pixel has never recorded the event this campaign optimizes for", async () => {
    getPixelEventBreakdown.mockResolvedValue({ PAGEVIEW: 5000, PURCHASE: 0 });
    const { advisories } = await run(plan({ optimization_event: "PURCHASE" }));
    expect(ids(advisories)).toContain("pixel_event");
  });

  it("reports the pixel as VERIFIED when it is tracking the event", async () => {
    const { advisories, verified } = await run(plan({ optimization_event: "PURCHASE" }));
    expect(ids(advisories)).not.toContain("pixel_event");
    expect(ids(verified)).toContain("pixel_event");
  });

  it("says nothing either way when no pixel resolved", async () => {
    const { advisories, verified } = await run(plan(), { pixelId: null });
    expect(ids(advisories)).not.toContain("pixel_event");
    expect(ids(verified)).not.toContain("pixel_event");
    expect(getPixelEventBreakdown).not.toHaveBeenCalled();
  });

  it("never lets a failing Meta call break the Review page", async () => {
    getPixelEventBreakdown.mockRejectedValue(new Error("meta down"));
    const { advisories } = await run(plan());
    expect(Array.isArray(advisories)).toBe(true);
  });
});

describe("the landing page, and whether it is still the page these ads use", () => {
  const checked = (over) => plan({
    destination_check: { url: "https://shop.com/serum", status: "clean", findings: [], ...over },
  });

  it("reports a clean page as verified, the only trace a passing check leaves", async () => {
    const { verified } = await run(checked());
    expect(verified.find((v) => v.id === "landing_page").url).toBe("https://shop.com/serum");
  });

  // The headline, not the paragraph. Review lists these; the full read is one
  // click away in the landing page panel.
  it("lists each finding by its short headline when the page had problems", async () => {
    const { advisories } = await run(checked({
      status: "issues",
      findings: [{
        severity: "warn",
        action: "Show the $48 price before they scroll",
        issue: "No price appears until the visitor scrolls past reviews, demos and an FAQ",
        fix: "Add the price next to the buy button on the first screen",
      }],
    }));
    const found = advisories.find((a) => a.id === "destination_findings");
    expect(found.title).toMatch(/1 thing to fix/);
    expect(found.steps[0]).toBe("Show the $48 price before they scroll");
  });

  // Plans stamped before `action` shipped still say something useful.
  it("falls back to issue and fix for a finding with no headline", async () => {
    const { advisories } = await run(checked({
      status: "issues",
      findings: [{ severity: "warn", issue: "No price shown", fix: "Show the $48 price" }],
    }));
    const found = advisories.find((a) => a.id === "destination_findings");
    expect(found.steps[0]).toBe("No price shown. Show the $48 price");
  });

  it("flags that the destination MOVED since Blot read it (the staleness bug)", async () => {
    const planData = checked();
    planData.product_focus.landing_url = "https://shop.com/a-different-page";
    const { advisories, verified } = await run(planData);

    const moved = advisories.find((a) => a.id === "destination_changed");
    expect(moved.why).toContain("https://shop.com/a-different-page");
    // The stale clean verdict must NOT still be presented as verified.
    expect(ids(verified)).not.toContain("landing_page");
  });

  it("does not call a trailing slash or a hash a change of destination", async () => {
    const planData = checked();
    planData.product_focus.landing_url = "https://shop.com/serum/#reviews";
    const { advisories, verified } = await run(planData);
    expect(ids(advisories)).not.toContain("destination_changed");
    expect(ids(verified)).toContain("landing_page");
  });

  it("asks the owner to check it themselves when Blot couldn't read the page", async () => {
    const { advisories } = await run(checked({ status: "unreachable" }));
    const a = advisories.find((x) => x.id === "destination_unreadable");
    expect(a.why).toMatch(/blocks automated visits/i);
    expect(a.steps[0]).toContain("https://shop.com/serum");
  });

  it("says nothing when no page was ever checked (a native lead form)", async () => {
    const { advisories, verified } = await run(plan());
    expect(ids(advisories)).not.toContain("destination_findings");
    expect(ids(verified)).not.toContain("landing_page");
  });
});

describe("Instagram identity, moved off the post-click dialog", () => {
  it("advises when the connected Instagram isn't linked to the ads Page", async () => {
    const { advisories } = await buildPreLaunchAdvisories({
      planData: plan(),
      integration: { access_token: "tok", metadata: { page_id: "page_1" } },
      instagramIntegration: { metadata: { instagram_account_id: "ig_9", page_id: "other_page" } },
      pixelId: null,
    });
    expect(ids(advisories)).toContain("instagram_identity");
    expect(advisories[0].title).toMatch(/isn't linked/i);
  });

  it("advises when there's no Instagram at all, and says ads still run", async () => {
    const { advisories } = await buildPreLaunchAdvisories({
      planData: plan(),
      integration: { access_token: "tok", metadata: { page_id: "page_1" } },
      pixelId: null,
    });
    const a = advisories.find((x) => x.id === "instagram_identity");
    expect(a.why).toMatch(/still run on Instagram/i);
  });

  it("stays silent when a real Instagram identity is connected", async () => {
    const { advisories } = await run(plan());
    expect(ids(advisories)).not.toContain("instagram_identity");
  });
});
