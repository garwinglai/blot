import { describe, it, expect } from "vitest";
import { cooldownVerdict, checkAnalysisCooldown } from "../analysisCooldown";

const NOW = Date.parse("2026-08-07T12:00:00Z");
const minutesAgo = (m) => new Date(NOW - m * 60000).toISOString();

describe("cooldownVerdict", () => {
  it("allows the first analysis (nothing to repeat)", () => {
    expect(cooldownVerdict({ lastAnalyzedAt: null, now: NOW }).blocked).toBe(false);
  });

  it("blocks a re-read inside the window and reports the time left", () => {
    const v = cooldownVerdict({ lastAnalyzedAt: minutesAgo(3), now: NOW, minutes: 15 });
    expect(v.blocked).toBe(true);
    expect(v.reason).toBe("cooling_down");
    expect(v.secondsLeft).toBe(12 * 60); // 15 - 3
  });

  it("allows once the window has passed", () => {
    expect(cooldownVerdict({ lastAnalyzedAt: minutesAgo(15), now: NOW, minutes: 15 }).blocked).toBe(false);
    expect(cooldownVerdict({ lastAnalyzedAt: minutesAgo(60), now: NOW, minutes: 15 }).blocked).toBe(false);
  });

  it("lifts immediately when the owner executed a move since the last read", () => {
    // The campaign genuinely changed, so this is new work, not a repeat.
    const v = cooldownVerdict({
      lastAnalyzedAt: minutesAgo(10),
      lastActionAt: minutesAgo(2),
      now: NOW,
      minutes: 15,
    });
    expect(v.blocked).toBe(false);
    expect(v.reason).toBe("acted_since");
  });

  it("still blocks when the only executed move predates the last read (already accounted for)", () => {
    const v = cooldownVerdict({
      lastAnalyzedAt: minutesAgo(5),
      lastActionAt: minutesAgo(90),
      now: NOW,
      minutes: 15,
    });
    expect(v.blocked).toBe(true);
  });

  it("never locks the owner out on bad data or a skewed clock", () => {
    expect(cooldownVerdict({ lastAnalyzedAt: "not-a-date", now: NOW }).blocked).toBe(false);
    expect(cooldownVerdict({ lastAnalyzedAt: minutesAgo(-30), now: NOW }).blocked).toBe(false); // future
    expect(cooldownVerdict({ lastAnalyzedAt: minutesAgo(1), now: NOW, minutes: 0 }).blocked).toBe(false); // disabled
  });

  it("rounds up so a sub-second remainder never shows as zero", () => {
    const v = cooldownVerdict({ lastAnalyzedAt: new Date(NOW - 1).toISOString(), now: NOW, minutes: 15 });
    expect(v.secondsLeft).toBe(15 * 60);
  });
});

describe("checkAnalysisCooldown", () => {
  function mockClient({ analyzedAt = null, executedAt = null, throws = false }) {
    return {
      from(table) {
        if (throws) throw new Error("db down");
        const data = table === "campaign_health_scores" ? { computed_at: analyzedAt } : { executed_at: executedAt };
        const chain = {
          select: () => chain, eq: () => chain, not: () => chain, order: () => chain,
          limit: () => ({ maybeSingle: async () => ({ data: analyzedAt || executedAt ? data : null }) }),
        };
        return chain;
      },
    };
  }

  it("blocks a campaign analyzed a moment ago", async () => {
    const v = await checkAnalysisCooldown({
      client: mockClient({ analyzedAt: minutesAgo(1) }),
      userId: "u1",
      metaCampaignId: "c1",
      now: NOW,
    });
    expect(v.blocked).toBe(true);
  });

  it("allows when the throttle can't be checked — a gate must never be the reason a read fails", async () => {
    const v = await checkAnalysisCooldown({
      client: mockClient({ throws: true }),
      userId: "u1",
      metaCampaignId: "c1",
      now: NOW,
    });
    expect(v.blocked).toBe(false);
    expect(v.reason).toBe("check_failed");
  });

  it("allows when required inputs are missing", async () => {
    expect((await checkAnalysisCooldown({ client: null, userId: "u1", metaCampaignId: "c1" })).blocked).toBe(false);
    expect((await checkAnalysisCooldown({ client: {}, userId: null, metaCampaignId: "c1" })).blocked).toBe(false);
  });
});
