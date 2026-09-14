/**
 * The review step must refuse anything the launch would refuse.
 *
 * ⚠️ Review runs push's own resolver (resolveAdSetOptimization) rather than a
 * separate hand-maintained mirror of what an ad set needs — two implementations
 * of that question cannot be kept in sync by discipline alone. These tests
 * assert that relationship rather than a list of messages: whatever the
 * resolver refuses, the review blocks, including codes nobody has written
 * copy for.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/services/meta/pixel", () => ({
  getPixelsForAdAccount: vi.fn(),
  computePixelStatus: vi.fn(),
}));

import { getPixelsForAdAccount, computePixelStatus } from "@/services/meta/pixel";
import { runPreLaunchChecks, setupBlockerFor } from "../preLaunchChecks";
import { PlanSetupError, resolveAdSetOptimization } from "@/lib/ads/plan/resolveOptimization";

const META = { accessToken: "tok", adAccountId: "act_1", pageId: "page_1" };

/** A leads plan whose single ad set runs an Instant Form. */
const instantFormPlan = (adSet = {}) => ({
  objective: "LEADS",
  lead_destination: "INSTANT_FORM",
  campaigns: [{ ad_sets: [{ name: "Prospecting — Atlanta", ...adSet }] }],
});

beforeEach(() => {
  vi.clearAllMocks();
  getPixelsForAdAccount.mockResolvedValue([]);
  computePixelStatus.mockReturnValue("active");
});

describe("review blocks what the launch would reject", () => {
  it("blocks the exact Instant-Form-with-no-form case that reached a live push", async () => {
    const r = await runPreLaunchChecks(instantFormPlan(), META);
    expect(r.pass).toBe(false);
    const blocker = r.blockers.find((b) => b.type === "setup_lead_form_missing");
    expect(blocker).toBeTruthy();
    expect(blocker.title).toBe("Instant Form isn't finished");
    // The ad set's own name is in the reason, so a mixed plan says WHICH one.
    expect(blocker.reason).toContain("Prospecting — Atlanta");
    expect(blocker.steps.length).toBeGreaterThan(0);
  });

  it("passes once the form exists", async () => {
    const r = await runPreLaunchChecks(instantFormPlan({ lead_form_id: "form_1" }), META);
    expect(r.blockers.filter((b) => b.type.startsWith("setup_"))).toEqual([]);
  });

  it("blocks an Instant Form plan when no Page is connected", async () => {
    const r = await runPreLaunchChecks(instantFormPlan({ lead_form_id: "form_1" }), {
      ...META, pageId: null,
    });
    expect(r.blockers.some((b) => b.type === "setup_page_missing")).toBe(true);
  });

  // ⚠️ One problem, one blocker. A four-ad-set plan all missing the same form is
  // one thing for the owner to go and fix, and four identical rows on the review
  // panel reads as four separate failures.
  it("does not repeat the same blocker once per ad set", async () => {
    const plan = {
      objective: "LEADS",
      lead_destination: "INSTANT_FORM",
      campaigns: [{
        ad_sets: [{ name: "A" }, { name: "A" }, { name: "A" }],
      }],
    };
    const r = await runPreLaunchChecks(plan, META);
    expect(r.blockers.filter((b) => b.type === "setup_lead_form_missing")).toHaveLength(1);
  });

  // A campaign carrying no ad sets still has to answer for the plan's own
  // destination — matching push's pre-flight, which validates a bare set.
  it("still checks a campaign that has no ad sets yet", async () => {
    const r = await runPreLaunchChecks(
      { objective: "LEADS", lead_destination: "INSTANT_FORM", campaigns: [{ ad_sets: [] }] },
      META,
    );
    expect(r.blockers.some((b) => b.type === "setup_lead_form_missing")).toBe(true);
  });
});

describe("setupBlockerFor", () => {
  // ⚠️ An unknown code must still block. Otherwise adding a launch requirement
  // to the resolver without also writing review copy for it creates a
  // requirement that launch enforces and review silently ignores.
  it("blocks on a code it has no copy for, carrying the raw reason", () => {
    const b = setupBlockerFor(new PlanSetupError("something_new", "Ad set needs a thing."));
    expect(b.type).toBe("setup_something_new");
    expect(b.reason).toBe("Ad set needs a thing.");
    expect(b.steps.length).toBeGreaterThan(0);
  });

  it("keys off the code, never the message wording", () => {
    const reworded = new PlanSetupError("lead_form_missing", "Totally different wording.");
    expect(setupBlockerFor(reworded).title).toBe("Instant Form isn't finished");
  });
});

describe("the resolver is the single authority", () => {
  // If this ever fails, the two sides have diverged again.
  it("throws a coded error the review knows how to render", () => {
    let caught = null;
    try {
      resolveAdSetOptimization(
        { objective: "LEADS", lead_destination: "INSTANT_FORM" },
        { name: "Set A" },
        { pixelId: null, pageId: "page_1" },
      );
    } catch (err) { caught = err; }
    expect(caught).toBeInstanceOf(PlanSetupError);
    expect(caught.code).toBe("lead_form_missing");
    expect(setupBlockerFor(caught).type).toBe("setup_lead_form_missing");
  });
});
