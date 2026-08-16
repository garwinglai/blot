import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * End-to-end cover for the challenge tracker: Stripe + Postgres in, the numbers
 * the meter draws out.
 *
 * This layer had no tests, which is how it shipped reading `meta_campaign_id`
 * off `campaign_plans` — a column that has never existed there. Postgres
 * rejected the query on every call, the error was destructured away, and every
 * account on the platform reported zero campaigns. A single test asserting "a
 * pushed Blot campaign is counted" would have caught it on day one.
 */

const stripeState = vi.hoisted(() => ({ sub: null, throws: false }));

vi.mock("@/services/stripe", () => ({
  getStripe: () => ({
    subscriptions: {
      retrieve: async () => {
        if (stripeState.throws) throw new Error("No such subscription");
        return stripeState.sub;
      },
    },
  }),
}));

// Never let a test reach the paid research call.
vi.mock("@/lib/billing/challengeCloseRate", () => ({
  resolveCloseRate: async () => ({ ratePct: 20, status: "published_default", sources: [] }),
}));

import { computeChallengeProgress } from "../challengeReport";
import { RUN_DAYS_TARGET } from "../challengeEligibility";

/**
 * Chainable Supabase stand-in. Every filter is a no-op — the point is what the
 * report DOES with rows, not re-testing PostgREST, so each table just hands back
 * whatever the test configured.
 */
const makeSupabase = (tables = {}) => ({
  from(table) {
    const result = tables[table] ?? { data: [], error: null };
    const chain = {};
    for (const m of ["select", "eq", "not", "in", "gte", "gt", "order", "limit"]) {
      chain[m] = () => chain;
    }
    chain.maybeSingle = () => Promise.resolve(result);
    chain.then = (res, rej) => Promise.resolve(result).then(res, rej);
    return chain;
  },
});

const ACCOUNT_CREATED = "2026-08-10T00:00:00.000Z";
const SUB_START = Date.parse("2026-08-10T00:00:00.000Z") / 1000;
const USER = "user-1";

const semiannualSub = { start_date: SUB_START, metadata: { interval: "semiannual" }, items: { data: [{ price: { id: "price_x" } }] } };
const monthlySub = { ...semiannualSub, metadata: { interval: "monthly" } };

/** A Blot campaign that reached Meta. */
const blotCampaigns = (ids) => ({ data: ids.map((id) => ({ meta_campaign_id: id })), error: null });

/** n consecutive spend days from `start`, each spending `usdPerDay`. */
const spendDays = (start, n, usdPerDay = 20, campaignId = "c1") => {
  const day0 = Date.parse(`${start}T00:00:00.000Z`);
  return {
    data: Array.from({ length: n }, (_, i) => ({
      date: new Date(day0 + i * 86400000).toISOString().slice(0, 10),
      campaign_id: campaignId,
      spend_cents: usdPerDay * 100,
      conversion_value_cents: 0,
      conversions: 0,
    })),
    error: null,
  };
};

const run = (tables, { plan = "light" } = {}) =>
  computeChallengeProgress({
    supabase: makeSupabase(tables),
    userId: USER,
    accountCreatedAt: ACCOUNT_CREATED,
    plan,
    stripeSubscriptionId: "sub_1",
  });

const ruleFor = (progress, key) => progress.rules.find((r) => r.key === key);

beforeEach(() => {
  stripeState.sub = semiannualSub;
  stripeState.throws = false;
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-08-15T00:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("gates before a term can exist", () => {
  it("reports nobody when Stripe can't be reached", async () => {
    // The localhost case: a test-mode key can't retrieve a live-mode
    // subscription, readSubscription swallows it, and there is no start date to
    // build a term from. Must degrade to "not in it", never to a fake term.
    stripeState.throws = true;
    const p = await run({ campaigns: blotCampaigns(["c1"]), campaign_metrics_daily: spendDays("2026-08-12", 5) });
    expect(p.enrolled).toBe(false);
    expect(p.pending).toBe(false);
    expect(p.ended).toBe(false);
  });

  it("does not enroll a monthly subscriber", async () => {
    stripeState.sub = monthlySub;
    const p = await run({ campaigns: blotCampaigns(["c1"]), campaign_metrics_daily: spendDays("2026-08-12", 5) });
    expect(p.enrolled).toBe(false);
    expect(p.pending).toBe(false);
  });
});

describe("pending — paid, nothing live yet", () => {
  it("is pending with a launch deadline when no Blot campaign has spent", async () => {
    const p = await run({ campaigns: { data: [], error: null } });
    expect(p.pending).toBe(true);
    expect(p.enrolled).toBe(false);
    expect(p.launchBy).toBe("2026-09-09T00:00:00.000Z");
  });

  it("stays pending when the account has ONLY imported campaigns", async () => {
    // ⚠️ The real dogfood shape: dozens of campaigns that were already live on
    // Meta before Blot. `source` filters them out at the query, so the mock
    // returns nothing — asserting that an account full of imported campaigns
    // still cannot start a term, which is exactly what the terms promise.
    const p = await run({ campaigns: { data: [], error: null }, campaign_metrics_daily: { data: [], error: null } });
    expect(p.pending).toBe(true);
    expect(p.startedAt).toBe(null);
  });

  it("drops out entirely once the 30 days pass with nothing launched", async () => {
    vi.setSystemTime(new Date("2026-09-20T00:00:00.000Z"));
    const p = await run({ campaigns: { data: [], error: null } });
    expect(p.pending).toBe(false);
    expect(p.enrolled).toBe(false);
  });

  it("survives a failed campaign query instead of crashing", async () => {
    // It still reads as "no campaigns" — but it now logs, which is the whole
    // difference between a bug that hides for months and one you can see.
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const p = await run({ campaigns: { data: null, error: { message: "column does not exist" } } });
    expect(p.pending).toBe(true);
    expect(spy).toHaveBeenCalled();
  });
});

describe("a running term", () => {
  const live = {
    campaigns: blotCampaigns(["c1"]),
    campaign_metrics_daily: spendDays("2026-08-12", 3, 20),
  };

  it("starts the term on the first day a Blot campaign spent", async () => {
    const p = await run(live);
    expect(p.enrolled).toBe(true);
    expect(p.pending).toBe(false);
    expect(p.startedAt).toBe("2026-08-12T00:00:00.000Z");
    expect(p.endsAt).toBe("2026-11-12T00:00:00.000Z");
  });

  it("counts campaigns, active days and spend off the same rows", async () => {
    const p = await run(live);
    expect(ruleFor(p, "build")).toMatchObject({ current: 1, target: 1, done: true });
    expect(ruleFor(p, "run")).toMatchObject({ current: 3, target: 60, done: false });
    expect(ruleFor(p, "spend")).toMatchObject({ current: 60, target: 3000, done: false });
  });

  it("uses the published targets, not the old ones", async () => {
    const p = await run(live);
    expect(RUN_DAYS_TARGET).toBe(60);
    expect(ruleFor(p, "run").target).toBe(60);
    // Rounded floor, and the results bar is the FULL bi-annual fee — the
    // challenge is three months but the refund is all six.
    expect(ruleFor(p, "spend").target).toBe(3000);
    expect(p.result.target).toBe(299);
  });

  it("prices the results bar off the plan, not a hardcoded number", async () => {
    const p = await run(live, { plan: "pro" });
    expect(p.result.target).toBe(599);
    expect(ruleFor(p, "spend").target).toBe(6000);
  });

  it("ignores spend that lands after the term closed", async () => {
    const withLate = {
      campaigns: blotCampaigns(["c1"]),
      campaign_metrics_daily: {
        data: [
          ...spendDays("2026-08-12", 2, 20).data,
          { date: "2026-11-13", campaign_id: "c1", spend_cents: 500000, conversion_value_cents: 0, conversions: 0 },
        ],
        error: null,
      },
    };
    const p = await run(withLate);
    // 2 days and $40 — the $5,000 day past the term end is not counted.
    expect(ruleFor(p, "run").current).toBe(2);
    expect(ruleFor(p, "spend").current).toBe(40);
  });

  it("does not start a term for a campaign launched after the deadline", async () => {
    vi.setSystemTime(new Date("2026-09-20T00:00:00.000Z"));
    const late = {
      campaigns: blotCampaigns(["c1"]),
      campaign_metrics_daily: spendDays("2026-09-15", 3), // day 36
    };
    const p = await run(late);
    expect(p.enrolled).toBe(false);
    expect(p.pending).toBe(false);
  });
});

describe("a finished term", () => {
  const qualified = {
    campaigns: blotCampaigns(["c1"]),
    // $50 a day for the 60 required days lands exactly on the $3,000 floor a
    // $299 plan carries. Exactly, not comfortably: a fixture that overshoots
    // stops noticing when the floor and the tracker drift apart.
    campaign_metrics_daily: spendDays("2026-08-12", RUN_DAYS_TARGET, 50),
  };

  it("stays reportable after the term ends, with its numbers intact", async () => {
    // The money bug: this used to collapse to NOT_ENROLLED, which told the user
    // they were never in the challenge on the day the refund became claimable
    // and made admin's "Refund owed" unreachable.
    vi.setSystemTime(new Date("2026-11-20T00:00:00.000Z"));
    const p = await run(qualified);
    expect(p.ended).toBe(true);
    expect(p.enrolled).toBe(false);
    expect(p.daysLeft).toBe(0);
    expect(p.rules).toHaveLength(3);
    expect(p.rulesMet).toBe(3);
    expect(p.result.done).toBe(false); // $0 made back against $299
  });

  it("clears every rule when the bar is actually met", async () => {
    vi.setSystemTime(new Date("2026-11-20T00:00:00.000Z"));
    const p = await run(qualified);
    expect(ruleFor(p, "run")).toMatchObject({ current: 60, done: true });
    expect(ruleFor(p, "spend")).toMatchObject({ current: 3000, done: true });
  });

  it("reads as made-it-back when revenue clears the fee", async () => {
    const won = {
      campaigns: blotCampaigns(["c1"]),
      campaign_metrics_daily: {
        data: spendDays("2026-08-12", 3, 20).data.map((r) => ({ ...r, conversion_value_cents: 20000 })),
        error: null,
      },
    };
    const p = await run(won);
    expect(p.result.current).toBe(600); // 3 x $200
    expect(p.result.done).toBe(true);
    expect(p.valuation.method).toBe("reported_sales");
  });
});
