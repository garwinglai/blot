import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  writeAdOutcome,
  updateOutcomeObserved,
  updateOutcomeUserResponse,
} from "../writeAdOutcome";

// Lightweight chainable Supabase mock — supports the .from().insert().select().single()
// and .from().update().eq() chains used by the writer service.
function makeMockClient({ insertResult, updateResult } = {}) {
  const inserts = [];
  const updates = [];

  return {
    inserts,
    updates,
    from(_table) {
      return {
        insert(row) {
          inserts.push({ row });
          return {
            select() {
              return {
                single: () => Promise.resolve(insertResult || { data: { id: "outcome-1", bucket_key: row.bucket_key }, error: null }),
              };
            },
          };
        },
        update(patch) {
          let chain;
          chain = {
            eq(_col, val) {
              updates.push({ patch, where: val });
              return Promise.resolve(updateResult || { error: null });
            },
          };
          return chain;
        },
      };
    },
  };
}

const VALID_BUCKET_INPUT = {
  product: { industry: "Skincare", type: "physical_product", aov_cents: 6000 },
  intent: {
    planned_audience_role: "cold",
    planned_optimization_event: "PURCHASE",
    planned_daily_budget_cents: 5000,
    objective: "OUTCOME_SALES",
  },
};

describe("writeAdOutcome", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("returns null on missing userId", async () => {
    const client = makeMockClient();
    const r = await writeAdOutcome(client, {
      userId: null,
      adId: "ad-1",
      planId: "plan-1",
      verdict: "killed",
      triggerFired: "spend_kill",
      metricsAtVerdict: {},
      bucketInput: VALID_BUCKET_INPUT,
    });
    expect(r).toBeNull();
    expect(client.inserts).toHaveLength(0);
  });

  it("returns null on missing adId / planId / verdict", async () => {
    const client = makeMockClient();
    const baseArgs = {
      userId: "user-1",
      triggerFired: "spend_kill",
      metricsAtVerdict: {},
      bucketInput: VALID_BUCKET_INPUT,
    };
    expect(await writeAdOutcome(client, { ...baseArgs, adId: null, planId: "p", verdict: "killed" })).toBeNull();
    expect(await writeAdOutcome(client, { ...baseArgs, adId: "a", planId: null, verdict: "killed" })).toBeNull();
    expect(await writeAdOutcome(client, { ...baseArgs, adId: "a", planId: "p", verdict: null })).toBeNull();
  });

  it("inserts with bucket_key derived from bucketInput", async () => {
    const client = makeMockClient();
    const r = await writeAdOutcome(client, {
      userId: "user-1",
      adId: "ad-1",
      campaignId: "meta_123",
      planId: "plan-1",
      verdict: "killed",
      triggerFired: "spend_kill",
      metricsAtVerdict: { cpa_cents: 8000, frequency: 4.3 },
      thresholdAtVerdict: { fatigue_frequency: { mid: 4.0 } },
      thresholdSetId: "thresh-1",
      bucketInput: VALID_BUCKET_INPUT,
    });
    expect(r).toBeTruthy();
    expect(client.inserts).toHaveLength(1);
    const insertedRow = client.inserts[0].row;
    expect(insertedRow.user_id).toBe("user-1");
    expect(insertedRow.ad_id).toBe("ad-1");
    expect(insertedRow.campaign_id).toBe("meta_123");
    expect(insertedRow.plan_id).toBe("plan-1");
    expect(insertedRow.verdict).toBe("killed");
    expect(insertedRow.trigger_fired).toBe("spend_kill");
    expect(insertedRow.threshold_set_id).toBe("thresh-1");
    expect(insertedRow.bucket_key).toHaveLength(64); // sha256 hex
  });

  it("returns null on DB error", async () => {
    const client = makeMockClient({
      insertResult: { data: null, error: { message: "RLS violation" } },
    });
    const r = await writeAdOutcome(client, {
      userId: "user-1",
      adId: "ad-1",
      planId: "plan-1",
      verdict: "killed",
      triggerFired: "spend_kill",
      metricsAtVerdict: {},
      bucketInput: VALID_BUCKET_INPUT,
    });
    expect(r).toBeNull();
  });

  it("uses default null campaignId when not provided", async () => {
    const client = makeMockClient();
    await writeAdOutcome(client, {
      userId: "user-1",
      adId: "ad-1",
      planId: "plan-1",
      verdict: "scaled",
      triggerFired: "scale_signal",
      metricsAtVerdict: {},
      bucketInput: VALID_BUCKET_INPUT,
    });
    expect(client.inserts[0].row.campaign_id).toBeNull();
  });
});

describe("updateOutcomeObserved", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("returns false when missing required args", async () => {
    const client = makeMockClient();
    expect(await updateOutcomeObserved(client, { outcomeId: null, outcomeObserved: {} })).toBe(false);
    expect(await updateOutcomeObserved(client, { outcomeId: "o-1", outcomeObserved: null })).toBe(false);
  });

  it("updates the row with observed outcome", async () => {
    const client = makeMockClient();
    const ok = await updateOutcomeObserved(client, {
      outcomeId: "outcome-1",
      outcomeObserved: { days_followed_up: 7, intervention_worked: true },
    });
    expect(ok).toBe(true);
    expect(client.updates).toHaveLength(1);
    expect(client.updates[0].where).toBe("outcome-1");
    expect(client.updates[0].patch.outcome_observed.intervention_worked).toBe(true);
    expect(client.updates[0].patch.updated_at).toBeDefined();
  });
});

describe("updateOutcomeUserResponse", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("returns false when userApproved isn't a boolean", async () => {
    const client = makeMockClient();
    expect(await updateOutcomeUserResponse(client, { outcomeId: "o-1", userApproved: null })).toBe(false);
    expect(await updateOutcomeUserResponse(client, { outcomeId: "o-1", userApproved: "yes" })).toBe(false);
  });

  it("updates with approval + optional modifications", async () => {
    const client = makeMockClient();
    const ok = await updateOutcomeUserResponse(client, {
      outcomeId: "outcome-1",
      userApproved: true,
      userModified: { new_budget_cents: 6000 },
    });
    expect(ok).toBe(true);
    expect(client.updates).toHaveLength(1);
    expect(client.updates[0].patch.user_approved).toBe(true);
    expect(client.updates[0].patch.user_modified.new_budget_cents).toBe(6000);
  });

  it("supports false (user declined intervention)", async () => {
    const client = makeMockClient();
    const ok = await updateOutcomeUserResponse(client, {
      outcomeId: "outcome-1",
      userApproved: false,
    });
    expect(ok).toBe(true);
    expect(client.updates[0].patch.user_approved).toBe(false);
  });
});
