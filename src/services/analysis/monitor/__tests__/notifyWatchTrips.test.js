import { describe, it, expect, vi } from "vitest";

// Email dispatch is a side effect we don't want to hit — stub the module.
vi.mock("@/services/email/campaignAlerts", () => ({
  maybeSendAlert: vi.fn(() => Promise.resolve()),
}));

import { notifyWatchTrips, titleFor, bodyFor } from "../notifyWatchTrips";
import { maybeSendAlert } from "@/services/email/campaignAlerts";

// Stub client: select chain for existing unread → { data: existing }; insert captures rows.
function makeClient({ existing = [] } = {}) {
  const calls = { inserted: null };
  const selectChain = {
    select: () => selectChain,
    eq: () => selectChain,
    then: undefined,
  };
  // resolve the existing-unread query: .from().select().eq().eq().eq().eq() → awaited
  selectChain.eq = () => selectChain;
  // Make the chain awaitable at the end by returning a thenable on the LAST eq.
  // Simpler: give the object a `.eq` that returns a promise-like after enough calls.
  let eqCount = 0;
  const chain = {
    select: () => chain,
    eq: () => {
      eqCount += 1;
      if (eqCount >= 4) return Promise.resolve({ data: existing, error: null });
      return chain;
    },
    insert: (rows) => {
      calls.inserted = rows;
      return Promise.resolve({ error: null });
    },
  };
  return { client: { from: () => chain }, calls };
}

// Notifications are severe-only now. dormant + no_conversions notify; the rest
// (break_even, cost_per_result, etc.) evaluate for prose but never ring the bell.
const TRIPS = [
  { key: "no_conversions", observed: 15000, message: "Spent $150 with no results yet.", decision: "check the pixel is firing" },
  { key: "dormant", observed: 3, message: "No delivery in 3 days.", decision: "check the budget" },
];

const NON_SEVERE_TRIPS = [
  { key: "break_even", observed: 6300, message: "Cost per result is $63, above the $50 bar.", decision: "reassess the economics" },
  { key: "cost_per_result", observed: 4200, message: "Cost per result is climbing.", decision: "reassess targeting" },
];

describe("notifyWatchTrips", () => {
  it("no-ops on empty trips", async () => {
    const { client } = makeClient();
    expect(await notifyWatchTrips(client, { userId: "u", planId: "p", campaignId: "c", trips: [] })).toEqual({ created: 0 });
  });

  it("filters out non-severe trips — only dormant + no_conversions ring the bell", async () => {
    const { client, calls } = makeClient({ existing: [] });
    const res = await notifyWatchTrips(client, { userId: "u", planId: "p1", campaignId: "cmp", trips: NON_SEVERE_TRIPS });
    expect(res.created).toBe(0);
    expect(calls.inserted).toBeNull();
    expect(maybeSendAlert).not.toHaveBeenCalled();
  });

  it("inserts one pointer notification per fresh severe trip, with dedup metadata + email", async () => {
    const { client, calls } = makeClient({ existing: [] });
    const res = await notifyWatchTrips(client, { userId: "u", planId: "p1", campaignId: "cmp", campaignName: "Ellie Pad", trips: TRIPS });
    expect(res.created).toBe(2);
    expect(calls.inserted).toHaveLength(2);
    const first = calls.inserted[0];
    expect(first.type).toBe("plan_watch");
    expect(first.campaign_id).toBe("cmp"); // the pointer
    expect(first.is_critical).toBe(false); // never a hard block
    // Title is the HEADLINE only; the campaign name rides in metadata (the bell
    // renders it as a subtitle, consistent across producers).
    expect(first.title).toBe("Spending with no conversions yet");
    expect(first.title).not.toContain("Ellie Pad");
    expect(first.body).toContain("no results yet");
    // observed rides in metadata so a chat opened from the alert grounds on the figure.
    expect(first.metadata).toEqual({ plan_id: "p1", trigger_key: "no_conversions", observed: 15000, campaign_name: "Ellie Pad" });
    expect(maybeSendAlert).toHaveBeenCalledTimes(2);
  });

  it("dedups against a still-unread notification for the same trigger", async () => {
    const { client, calls } = makeClient({ existing: [{ metadata: { plan_id: "p1", trigger_key: "no_conversions" } }] });
    const res = await notifyWatchTrips(client, { userId: "u", planId: "p1", campaignId: "cmp", trips: TRIPS });
    // no_conversions already unread → only dormant is fresh
    expect(res.created).toBe(1);
    expect(calls.inserted).toHaveLength(1);
    expect(calls.inserted[0].metadata.trigger_key).toBe("dormant");
  });

  it("creates nothing when every severe trip is already unread", async () => {
    const { client, calls } = makeClient({
      existing: [{ metadata: { trigger_key: "no_conversions" } }, { metadata: { trigger_key: "dormant" } }],
    });
    const res = await notifyWatchTrips(client, { userId: "u", planId: "p1", campaignId: "cmp", trips: TRIPS });
    expect(res.created).toBe(0);
    expect(calls.inserted).toBeNull();
  });
});

describe("notification copy (house style)", () => {
  const dormant = { key: "dormant", message: "No delivery in 3 days.", decision: "check the budget, schedule, and Meta account status" };

  it("titleFor returns the alert headline only (campaign name lives in metadata)", () => {
    expect(titleFor(dormant)).toBe("Your campaign stopped delivering");
    expect(titleFor(dormant)).not.toContain("|"); // no campaign prefix, no em dash
  });

  it("bodyFor capitalizes the decision so it reads as a clean second sentence", () => {
    expect(bodyFor(dormant)).toBe("No delivery in 3 days. Check the budget, schedule, and Meta account status");
  });

  it("bodyFor handles a missing decision without a trailing space", () => {
    expect(bodyFor({ message: "No delivery in 3 days." })).toBe("No delivery in 3 days.");
  });
});
