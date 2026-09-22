import { describe, it, expect } from "vitest";
import {
  normalizeSchedule, effectiveAdSetSchedule, campaignScheduleSummary, formatSchedule,
} from "../scheduleSummary";
import { buildAdSetScheduleUpdate } from "../adSetEditTransforms";
import { getAdSets } from "../adSetAccessors";

/**
 * The flight moved from the campaign to the ad set because Meta keeps it there — the
 * campaign's start_time is read-only and merged from its ad sets, so the campaign-level
 * write was accepted and dropped. These lock in the two things that has to mean: an ad set
 * with no dates of its own still runs the plan's, and a campaign whose ad sets disagree
 * never reports one of them as the campaign's own.
 */
const plan = (over = {}) => ({
  schedule: { start_date: "2026-10-01", end_date: "2026-10-15", duration_days: 14 },
  campaigns: [{ ad_sets: [{ name: "A" }, { name: "B" }] }],
  ...over,
});

describe("effectiveAdSetSchedule", () => {
  it("prefers the ad set's own flight", () => {
    const own = { start_date: "2026-11-01", end_date: "2026-11-08", duration_days: 7 };
    expect(effectiveAdSetSchedule(plan(), { schedule: own })).toEqual(own);
  });

  /**
   * ⚠️ THE FALLBACK IS THE WHOLE MIGRATION. Every plan built before the field moved stores
   * one flight at plan level; without this they would all read as having no dates and the
   * nav tree would flag a schedule gap on campaigns that have run for weeks.
   */
  it("falls back to the plan's when the ad set has none, however that is spelled", () => {
    expect(effectiveAdSetSchedule(plan(), {})).toEqual(plan().schedule);
    expect(effectiveAdSetSchedule(plan(), { schedule: null })).toEqual(plan().schedule);
    expect(effectiveAdSetSchedule(plan(), undefined)).toEqual(plan().schedule);
  });

  it("is null when neither has one, rather than inventing dates", () => {
    expect(effectiveAdSetSchedule({ schedule: null }, {})).toBeNull();
  });
});

describe("campaignScheduleSummary", () => {
  it("reads as one flight while the ad sets agree", () => {
    const pd = plan();
    expect(campaignScheduleSummary(pd, getAdSets(pd))).toBe("Oct 1 – Oct 15 · 14 days");
  });

  /**
   * ⚠️ IT NEVER SHOWS ONE AD SET'S DATES AS THE CAMPAIGN'S. That is exactly what Meta's own
   * merged start_time does, and it is how a retargeting set starting a week late becomes
   * invisible on the page above it.
   */
  it("says the ad sets disagree rather than picking one", () => {
    const pd = plan();
    const sets = [{ schedule: { start_date: "2026-10-01", duration_days: 14 } }, {}];
    const line = campaignScheduleSummary({ ...pd, schedule: { start_date: "2026-12-01", duration_days: 3 } }, sets);
    expect(line).toMatch(/varies by ad set/i);
    expect(line).toContain("2 flights");
  });

  it("falls back to the plan's own line when there are no ad sets yet", () => {
    expect(campaignScheduleSummary(plan(), [])).toBe("Oct 1 – Oct 15 · 14 days");
  });
});

describe("formatSchedule", () => {
  it("treats a duration with no start as a real schedule — campaigns start when you launch", () => {
    expect(formatSchedule({ duration_days: 14 })).toBe("Starts when you launch · 14 days");
  });

  it("only says nothing when there is genuinely nothing", () => {
    expect(formatSchedule({})).toBe("—");
    expect(formatSchedule(null)).toBe("—");
  });

  it("calls a start with no end ongoing, because that is what Meta does with it", () => {
    expect(formatSchedule({ start_date: "2026-10-01" })).toMatch(/runs until you pause/);
    expect(normalizeSchedule({ start_date: "2026-10-01" }).isOngoing).toBe(true);
  });
});

describe("buildAdSetScheduleUpdate", () => {
  it("writes only the ad set it was asked about", () => {
    const pd = plan();
    const next = getAdSets(buildAdSetScheduleUpdate(pd, 1, { start_date: "2026-11-01", end_date: "2026-11-08", duration_days: 7 }));
    expect(next[0].schedule).toBeUndefined();
    expect(next[1].schedule).toEqual({ start_date: "2026-11-01", end_date: "2026-11-08", duration_days: 7 });
  });

  it("hands an emptied schedule back to the plan rather than leaving the ad set with none", () => {
    const withOwn = buildAdSetScheduleUpdate(plan(), 0, { start_date: "2026-11-01", duration_days: 7 });
    const cleared = getAdSets(buildAdSetScheduleUpdate({ ...plan(), ...withOwn }, 0, null));
    expect(cleared[0].schedule).toBeNull();
    expect(effectiveAdSetSchedule(plan(), cleared[0])).toEqual(plan().schedule);
  });
});
