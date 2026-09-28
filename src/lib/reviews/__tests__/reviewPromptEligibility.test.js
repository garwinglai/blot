import { describe, it, expect } from "vitest";
import { evaluateReviewPrompt } from "../reviewPromptEligibility";

const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (n) => new Date(Date.now() - n * DAY_MS).toISOString();

/**
 * Chainable Supabase stub. Every builder method returns itself, and the object
 * is thenable so both `await query` and `await query.maybeSingle()` resolve to
 * the configured result.
 *
 * `tables` maps a table name to a result, or to an ARRAY of results consumed in
 * call order. The array form matters: beatBreakEven queries campaign_plans a
 * second time for plan_data, so the two reads need different shapes.
 */
function makeSupabase(tables) {
  const queues = Object.fromEntries(
    Object.entries(tables).map(([k, v]) => [k, Array.isArray(v) ? [...v] : [v]])
  );
  return {
    from(table) {
      const queue = queues[table];
      const result = (queue && (queue.length > 1 ? queue.shift() : queue[0])) || { data: null };
      const q = {
        select: () => q,
        eq: () => q,
        gte: () => q,
        order: () => q,
        limit: () => q,
        is: () => q,
        not: () => q,
        maybeSingle: () => Promise.resolve(result),
        then: (res, rej) => Promise.resolve(result).then(res, rej),
      };
      return q;
    },
  };
}

const run = (tables, userCreatedAt = daysAgo(10)) =>
  evaluateReviewPrompt({ userId: "u1", userCreatedAt, supabase: makeSupabase(tables) });

const plan = (over = {}) => ({
  id: "p1",
  status: "draft",
  source: "blot_authored",
  campaign_entity_id: null,
  updated_at: daysAgo(5),
  last_analyzed_at: null,
  analysis_error: null,
  ...over,
});

describe("evaluateReviewPrompt — blockers", () => {
  it("never asks again once submitted", async () => {
    const r = await run({ testimonials: { data: { submitted_at: daysAgo(1) } } });
    expect(r).toMatchObject({ eligible: false, reason: "already_submitted" });
  });

  it("stops permanently after the second dismissal", async () => {
    const r = await run({ testimonials: { data: { dismiss_count: 2 } } });
    expect(r).toMatchObject({ eligible: false, reason: "dismissed_enough" });
  });

  it("stays quiet inside the 90 day cooldown", async () => {
    const r = await run({
      testimonials: { data: { dismiss_count: 1, last_dismissed_at: daysAgo(30) } },
    });
    expect(r).toMatchObject({ eligible: false, reason: "cooling_down" });
  });

  it("asks again once the cooldown has passed", async () => {
    const r = await run({
      testimonials: { data: { dismiss_count: 1, last_dismissed_at: daysAgo(120) } },
      campaign_plans: { data: [plan(), plan({ id: "p2" })] },
    });
    expect(r).toMatchObject({ eligible: true, triggerReason: "repeat_use" });
  });

  // The failure mode that matters: a missing table or a transient error must
  // not read as "no row, so nag them".
  it("fails closed when the lookup errors", async () => {
    const r = await run({ testimonials: { data: null, error: { message: "no such table" } } });
    expect(r).toMatchObject({ eligible: false, reason: "lookup_failed" });
  });

  it("does not ask someone who has never built a plan", async () => {
    const r = await run({ testimonials: { data: null }, campaign_plans: { data: [] } });
    expect(r).toMatchObject({ eligible: false, reason: "no_plans" });
  });
});

describe("evaluateReviewPrompt — ladder", () => {
  it("fires shipped once a pushed plan has settled for 24h", async () => {
    const r = await run({
      testimonials: { data: null },
      campaign_plans: { data: [plan({ status: "pushed", updated_at: daysAgo(3) })] },
    });
    expect(r).toMatchObject({ eligible: true, triggerReason: "shipped" });
  });

  it("holds off on a push from ten minutes ago", async () => {
    const r = await run({
      testimonials: { data: null },
      campaign_plans: {
        data: [plan({ status: "pushed", updated_at: new Date(Date.now() - 600000).toISOString() })],
      },
    });
    expect(r).toMatchObject({ eligible: false, reason: "too_early" });
  });

  // The analyze route flips inferred plans to status='pushed' so cron watches
  // them. Counting that as a launch would fire the prompt off the onboarding
  // checklist's "Analyze your campaign" step, 24h later, through this rung.
  it("does not treat an analyzed inferred plan as shipped", async () => {
    const r = await run({
      testimonials: { data: null },
      campaign_plans: {
        data: [
          plan({
            status: "pushed",
            source: "meta_inferred",
            updated_at: daysAgo(3),
            last_analyzed_at: daysAgo(3),
          }),
        ],
      },
    });
    expect(r).toMatchObject({ eligible: false, reason: "too_early" });
  });

  // One analysis is the onboarding checklist item, so it must not fire.
  it("does not fire analyzed on a single analysis", async () => {
    const r = await run({
      testimonials: { data: null },
      campaign_plans: { data: [plan({ last_analyzed_at: daysAgo(2) })] },
    });
    expect(r).toMatchObject({ eligible: false, reason: "too_early" });
  });

  it("fires analyzed on the second analyzed campaign", async () => {
    const r = await run({
      testimonials: { data: null },
      campaign_plans: {
        data: [
          plan({ last_analyzed_at: daysAgo(2) }),
          plan({ id: "p2", last_analyzed_at: daysAgo(1) }),
        ],
      },
    });
    expect(r).toMatchObject({ eligible: true, triggerReason: "analyzed" });
  });

  it("does not count an analysis that failed", async () => {
    const r = await run({
      testimonials: { data: null },
      campaign_plans: {
        data: [
          plan({ last_analyzed_at: daysAgo(2) }),
          plan({ id: "p2", last_analyzed_at: daysAgo(1), analysis_error: "Meta timeout" }),
        ],
      },
    });
    // Two plans, so it falls through to repeat_use rather than analyzed.
    expect(r).toMatchObject({ eligible: true, triggerReason: "repeat_use" });
  });

  it("fires repeat_use on a second plan", async () => {
    const r = await run({
      testimonials: { data: null },
      campaign_plans: { data: [plan(), plan({ id: "p2" })] },
    });
    expect(r).toMatchObject({ eligible: true, triggerReason: "repeat_use" });
  });

  it("fires tenure at 90 days with a single plan", async () => {
    const r = await run(
      { testimonials: { data: null }, campaign_plans: { data: [plan()] } },
      daysAgo(95)
    );
    expect(r).toMatchObject({ eligible: true, triggerReason: "tenure" });
  });

  it("waits when there is one plan and the account is new", async () => {
    const r = await run(
      { testimonials: { data: null }, campaign_plans: { data: [plan()] } },
      daysAgo(10)
    );
    expect(r).toMatchObject({ eligible: false, reason: "too_early" });
  });
});

describe("evaluateReviewPrompt — beat_break_even", () => {
  const pushedPlan = plan({ status: "pushed", campaign_entity_id: "c1", updated_at: daysAgo(3) });

  it("wins over shipped when the CPA came in under break-even", async () => {
    const r = await run({
      testimonials: { data: null },
      campaign_plans: [
        { data: [pushedPlan] },
        { data: { plan_data: { commitment: { side_check: { break_even_per_result_cents: 5000 } } } } },
      ],
      campaigns: { data: { meta_campaign_id: "m1" } },
      campaign_metrics_daily: { data: [{ spend_cents: 10000, conversions: 5 }] },
    });
    expect(r).toMatchObject({ eligible: true, triggerReason: "beat_break_even" });
  });

  it("falls through to shipped when the CPA is over break-even", async () => {
    const r = await run({
      testimonials: { data: null },
      campaign_plans: [
        { data: [pushedPlan] },
        { data: { plan_data: { commitment: { side_check: { break_even_per_result_cents: 1000 } } } } },
      ],
      campaigns: { data: { meta_campaign_id: "m1" } },
      campaign_metrics_daily: { data: [{ spend_cents: 10000, conversions: 5 }] },
    });
    expect(r).toMatchObject({ eligible: true, triggerReason: "shipped" });
  });

  // Two conversions is noise, not a result.
  it("ignores a CPA built on too few conversions", async () => {
    const r = await run({
      testimonials: { data: null },
      campaign_plans: [
        { data: [pushedPlan] },
        { data: { plan_data: { commitment: { side_check: { break_even_per_result_cents: 5000 } } } } },
      ],
      campaigns: { data: { meta_campaign_id: "m1" } },
      campaign_metrics_daily: { data: [{ spend_cents: 100, conversions: 2 }] },
    });
    expect(r).toMatchObject({ eligible: true, triggerReason: "shipped" });
  });

  // Missing Meta data must never BLOCK — it just isn't the top rung.
  it("never blocks when metrics have not synced", async () => {
    const r = await run({
      testimonials: { data: null },
      campaign_plans: [{ data: [pushedPlan] }, { data: null }],
      campaigns: { data: { meta_campaign_id: "m1" } },
      campaign_metrics_daily: { data: [] },
    });
    expect(r).toMatchObject({ eligible: true, triggerReason: "shipped" });
  });
});
