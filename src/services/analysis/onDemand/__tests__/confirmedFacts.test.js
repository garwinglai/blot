import { describe, it, expect } from "vitest";
import { buildLedgerContinuity, loadConfirmedFacts } from "../confirmedFacts";

describe("buildLedgerContinuity", () => {
  const now = Date.parse("2026-06-30T00:00:00Z");

  it("splits resolved ledger rows into facts, tasks, and declined checks", () => {
    const rows = [
      { kind: "question", title: "Lead-to-sale close rate?", status: "answered", fact_value: 0.3, fact_unit: "ratio", fact_key: "lead_close_rate", resolved_at: "2026-06-28T00:00:00Z" },
      { kind: "manual_task", title: "Fix the landing page hero", status: "completed", monitor_note: "landing-to-lead rate", resolved_at: "2026-06-27T00:00:00Z" },
      { kind: "advisory", title: "Confirm lead quality", status: "dismissed", resolved_at: "2026-06-29T00:00:00Z" },
    ];
    const out = buildLedgerContinuity(rows, now);

    expect(out.confirmed_facts).toHaveLength(1);
    expect(out.confirmed_facts[0]).toMatchObject({ q: "Lead-to-sale close rate?", fact_key: "lead_close_rate", days_since: 2 });
    expect(out.confirmed_facts[0].a).toContain("0.3");

    expect(out.completed_tasks).toHaveLength(1);
    expect(out.completed_tasks[0]).toMatchObject({ task: "Fix the landing page hero", monitor: "landing-to-lead rate", days_since: 3 });

    expect(out.declined_checks).toHaveLength(1);
    expect(out.declined_checks[0]).toMatchObject({ item: "Confirm lead quality", days_since: 1 });
  });

  it("uses free-text answer when no numeric fact is present", () => {
    const out = buildLedgerContinuity(
      [{ kind: "question", title: "What changed?", status: "answered", answer_text: "raised the price", resolved_at: "2026-06-30T00:00:00Z" }],
      now,
    );
    expect(out.confirmed_facts[0].a).toBe("raised the price");
  });
});

describe("loadConfirmedFacts", () => {
  // Minimal Supabase query-builder mock: every chainable returns `this`, and the
  // terminal order() resolves to the seeded rows.
  function mockClient(rows) {
    const builder = {};
    for (const m of ["from", "select", "eq", "in", "not", "or"]) builder[m] = () => builder;
    let orderCalls = 0;
    builder.order = () => {
      orderCalls += 1;
      // The service chains .order() twice; resolve on the second (awaited) call.
      return orderCalls >= 2 ? Promise.resolve({ data: rows, error: null }) : builder;
    };
    return builder;
  }

  it("picks the newest value per key and lets campaign scope win over business", async () => {
    const rows = [
      { fact_key: "lead_close_rate", fact_value: 0.35, fact_unit: "ratio", fact_scope: "campaign", campaign_id: "c1", resolved_at: "2026-06-29T00:00:00Z" },
      { fact_key: "lead_close_rate", fact_value: 0.2, fact_unit: "ratio", fact_scope: "business", campaign_id: "c9", resolved_at: "2026-06-30T00:00:00Z" },
    ];
    const { byKey } = await loadConfirmedFacts(mockClient(rows), "user_1", "c1");
    expect(byKey.lead_close_rate.value).toBe(0.35);
    expect(byKey.lead_close_rate.scope).toBe("campaign");
  });

  it("returns empty without a user id", async () => {
    const out = await loadConfirmedFacts(mockClient([]), null, "c1");
    expect(out).toEqual({ byKey: {}, list: [] });
  });
});
