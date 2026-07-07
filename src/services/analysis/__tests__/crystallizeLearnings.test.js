import { describe, it, expect, vi, beforeEach } from "vitest";

const writeSpy = vi.fn(() => Promise.resolve());
vi.mock("../writeProductLearnings", () => ({
  writeProductLearnings: (client, args) => writeSpy(client, args),
}));

import { isCampaignEnded, pickTrigger, maybeCrystallizeLearnings } from "../crystallizeLearnings";

const liveFresh = { campaignDetail: { effectiveStatus: "ACTIVE" }, last7Days: { impressions: 5000 }, today: { impressions: 200 } };
const pausedFresh = { campaignDetail: { effectiveStatus: "PAUSED" }, last7Days: { impressions: 0 } };
const dormantFresh = { campaignDetail: { effectiveStatus: "ACTIVE" }, last7Days: { impressions: 0 }, today: { impressions: 0 } };

function fakeAdmin(plan) {
  const builder = {
    select: () => builder,
    eq: () => builder,
    order: () => builder,
    limit: () => builder,
    maybeSingle: () => Promise.resolve({ data: plan }),
  };
  return { from: () => builder };
}

const endedPlan = { id: "p1", campaign_id: "camp_1", plan_data: { game_plan: { launch_date: "2026-01-01", duration_days: 14 } } };

describe("isCampaignEnded", () => {
  it("live + delivering → false", () => expect(isCampaignEnded(liveFresh)).toBe(false));
  it("non-ACTIVE status → true", () => expect(isCampaignEnded(pausedFresh)).toBe(true));
  it("ACTIVE but no recent delivery → true", () => expect(isCampaignEnded(dormantFresh)).toBe(true));
});

describe("pickTrigger", () => {
  it("past planned end → wrap_up", () => {
    expect(pickTrigger(endedPlan, Date.parse("2026-02-01"))).toBe("wrap_up");
  });
  it("before planned end → early_pause", () => {
    const plan = { plan_data: { game_plan: { launch_date: "2026-01-01", duration_days: 60 } } };
    expect(pickTrigger(plan, Date.parse("2026-01-20"))).toBe("early_pause");
  });
  it("no launch/duration → early_pause", () => {
    expect(pickTrigger({ plan_data: {} })).toBe("early_pause");
  });
});

describe("maybeCrystallizeLearnings", () => {
  beforeEach(() => writeSpy.mockClear());

  it("no-ops on a live campaign (never queries or writes)", async () => {
    const ok = await maybeCrystallizeLearnings({ adminClient: fakeAdmin(endedPlan), userId: "u1", metaCampaignId: "camp_1", fresh: liveFresh });
    expect(ok).toBe(false);
    expect(writeSpy).not.toHaveBeenCalled();
  });

  it("no-ops when there's no linked plan", async () => {
    const ok = await maybeCrystallizeLearnings({ adminClient: fakeAdmin(null), userId: "u1", metaCampaignId: "camp_1", fresh: pausedFresh });
    expect(ok).toBe(false);
    expect(writeSpy).not.toHaveBeenCalled();
  });

  it("writes learnings for a finished campaign with a launch date", async () => {
    const ok = await maybeCrystallizeLearnings({ adminClient: fakeAdmin(endedPlan), userId: "u1", metaCampaignId: "camp_1", fresh: pausedFresh });
    expect(ok).toBe(true);
    expect(writeSpy).toHaveBeenCalledTimes(1);
    const [, args] = writeSpy.mock.calls[0];
    expect(args).toMatchObject({ userId: "u1", plan: endedPlan, trigger: "wrap_up" });
  });

  it("no-ops on missing args", async () => {
    expect(await maybeCrystallizeLearnings({ adminClient: null, userId: "u1", metaCampaignId: "c", fresh: pausedFresh })).toBe(false);
    expect(await maybeCrystallizeLearnings({ adminClient: fakeAdmin(endedPlan), userId: "u1", metaCampaignId: "c", fresh: null })).toBe(false);
  });
});
