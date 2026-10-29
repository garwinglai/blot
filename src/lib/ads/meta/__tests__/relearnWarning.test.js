import { describe, it, expect } from "vitest";
import { relearnWarning, settleLine, engagementFrom } from "../relearnWarning";
import { deliveredFor } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SetupTab/RelearnWarning";

describe("relearnWarning", () => {
  // Owner, 2026-10-29: show the risk plainly and let them continue. Every effect listed.
  it("for an ad that has run, lists review, social proof, the whole ad set relearning, and what learning does", () => {
    const w = relearnWarning({ scope: "ad", adSetName: "Prospecting", adCount: 3, resultsPerWeek: 4, delivered: true, engagement: 12 });
    expect(w.lead).toBe("This changes a live ad. It stays the same ad with its results so far, but:");
    expect(w.before).toEqual([
      "Meta reviews it again before the new version runs, usually within 24 hours.",
      "Its likes, comments and shares may disappear, so people seeing it lose that social proof.",
    ]);
    expect(w.learning).toBe('This restarts learning for the ad set "Prospecting", so it affects all 3 of its ads, not just this one.');
    expect(w.during).toEqual([
      "Cost per result usually goes up and is less stable from day to day.",
      "It takes about 50 results to settle. At this ad set's pace of 4 results a week, that is about 13 weeks.",
      "Blot judges the new version only on its results from today on. The old version keeps the results it earned.",
    ]);
  });

  // Live 2026-10-29: a paused ad that never delivered was warned about likes it did not have
  // and a learning phase it never entered.
  it("tells an ad that never ran that nothing is lost, and keeps only the review", () => {
    const w = relearnWarning({ scope: "ad", delivered: false, engagement: null });
    expect(w.lead).toBe("This ad has not run yet, so nothing is lost: no results, no likes and no learning to restart.");
    expect(w.before).toEqual(["Meta reviews the change before the ad can run, usually within 24 hours."]);
    expect(w.learning).toBeNull();
    expect(w.during).toEqual([]);
  });

  it("drops the social-proof line when the ad has no likes, comments or shares", () => {
    const w = relearnWarning({ scope: "ad", delivered: true, engagement: 0 });
    expect(w.before.join(" ")).not.toMatch(/likes/);
  });

  // Unknown is not "nothing to lose": a read that did not answer keeps the full warning.
  it("warns in full when it could not tell what the ad has done", () => {
    const w = relearnWarning({ scope: "ad", delivered: null, engagement: null });
    expect(w.before).toHaveLength(2);
    expect(w.learning).toMatch(/restarts learning/);
  });

  it("an ad set change skips the ad-only effects and promises nothing about Blot it does not do", () => {
    const w = relearnWarning({ scope: "adset", adSetName: "Retargeting", delivered: true });
    expect(w.before).toEqual([]);
    expect(w.during.at(-1)).toBe("Results from before today stop predicting what comes next.");
  });

  // On a campaign budget a bid change can send several ad sets back at once (Meta's help).
  it("a campaign change says every ad set may relearn", () => {
    expect(relearnWarning({ scope: "campaign" }).learning).toBe("Every ad set in this campaign may restart learning.");
  });

  it("never uses an em dash or a semicolon of its own (UI copy rule)", () => {
    for (const p of [{ scope: "ad", adCount: 2, resultsPerWeek: 0 }, { scope: "ad", delivered: false }, { scope: "campaign" }]) {
      const w = relearnWarning(p);
      expect([w.lead, ...w.before, w.learning, ...w.during].filter(Boolean).join(" ")).not.toMatch(/[—;]/);
    }
  });
});

describe("settleLine", () => {
  it("says only the general rule until the pace is known", () => {
    expect(settleLine(null)).toBe("It takes about 50 results to settle.");
  });
  it("is honest when the ad set has no results to relearn from", () => {
    expect(settleLine(0)).toMatch(/no results in the last 7 days/);
  });
  it("reads a fast ad set as about a week", () => {
    expect(settleLine(80)).toMatch(/about a week\.$/);
  });
});

describe("engagementFrom", () => {
  it("adds likes, comments and shares", () => {
    expect(engagementFrom([
      { action_type: "post_reaction", value: "5" }, { action_type: "comment", value: "2" },
      { action_type: "post", value: "1" }, { action_type: "link_click", value: "40" },
    ])).toBe(8);
  });
  it("is null when Meta gave no actions", () => {
    expect(engagementFrom(undefined)).toBeNull();
  });
});

describe("deliveredFor", () => {
  const ins = (impressions) => ({ insights: { impressions } });
  it("reads an ad's own lifetime impressions", () => {
    expect(deliveredFor("ad", { ad: ins(10), set: ins(10) })).toBe(true);
    expect(deliveredFor("ad", { ad: ins(0), set: ins(0) })).toBe(false);
  });
  // No insights is what Meta returns for an ad that never ran AND what a failed read returns.
  it("calls an ad with no insights never-run only when its ad set agrees", () => {
    expect(deliveredFor("ad", { ad: { insights: null }, set: ins(0) })).toBe(false);
    expect(deliveredFor("ad", { ad: { insights: null }, set: ins(500) })).toBe(true);
    expect(deliveredFor("ad", { ad: { insights: null }, set: undefined })).toBeNull();
  });
  it("is unknown until the reads answer", () => {
    expect(deliveredFor("ad", {})).toBeNull();
    expect(deliveredFor("campaign", { sets: undefined })).toBeNull();
  });
});
