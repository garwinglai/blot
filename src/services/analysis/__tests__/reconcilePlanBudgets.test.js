/**
 * The plan going stale against Ads Manager is a correctness bug, not a cosmetic one:
 * break-even, pacing and "should we scale" all read plan_data, so a budget that moved
 * in Meta and not here makes every one of those answers wrong by the size of the gap.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const appendAuditEntry = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/ads/business/planAudit", () => ({ appendAuditEntry }));

const { reconcilePlanBudgets } = await import("../reconcilePlanBudgets");

/** Records what was written so a test can tell "mutated in memory" from "persisted". */
function client(writes = []) {
  return {
    writes,
    from: () => ({
      update: (patch) => ({
        eq: (_col, id) => {
          writes.push({ id, patch });
          return Promise.resolve({ error: null });
        },
      }),
    }),
  };
}

const CBO_PLAN = () => ({
  id: "plan1",
  plan_data: {
    campaigns: [{ meta_campaign_id: "120c", budget_cents: 5000, ad_sets: [] }],
  },
});

beforeEach(() => appendAuditEntry.mockClear());

describe("reconcilePlanBudgets", () => {
  it("pulls a CBO budget raised in Ads Manager into the plan", async () => {
    const planRow = CBO_PLAN();
    const writes = [];
    const out = await reconcilePlanBudgets(client(writes), {
      planRow,
      metaCampaignId: "120c",
      campaignDetail: { dailyBudget: 8000 },
      adSetSummaries: null,
    });

    expect(out.reconciled).toBe(1);
    // In memory AND in the database — the caller rebuilds its plan summary from the
    // object, so correcting only the row would leave this run reading the old number.
    expect(planRow.plan_data.campaigns[0].budget_cents).toBe(8000);
    expect(writes).toHaveLength(1);
    expect(writes[0].id).toBe("plan1");
    expect(appendAuditEntry).toHaveBeenCalledTimes(1);
    // The audit has to say it wasn't Blot's move, or the history reads as if Blot did it.
    expect(appendAuditEntry.mock.calls[0][2]).toMatchObject({ by: "meta", trigger: "meta_drift" });
    expect(appendAuditEntry.mock.calls[0][2].reason).toContain("$50.00");
    expect(appendAuditEntry.mock.calls[0][2].reason).toContain("$80.00");
  });

  it("leaves the plan alone when nothing moved", async () => {
    const writes = [];
    const out = await reconcilePlanBudgets(client(writes), {
      planRow: CBO_PLAN(),
      metaCampaignId: "120c",
      campaignDetail: { dailyBudget: 5000 },
    });
    expect(out.reconciled).toBe(0);
    expect(writes).toHaveLength(0);
    expect(appendAuditEntry).not.toHaveBeenCalled();
  });

  it("ignores sub-dollar noise", async () => {
    // Minor-unit rounding is not an owner editing their budget.
    const out = await reconcilePlanBudgets(client(), {
      planRow: CBO_PLAN(),
      metaCampaignId: "120c",
      campaignDetail: { dailyBudget: 5099 },
    });
    expect(out.reconciled).toBe(0);
  });

  it("refuses to treat a null or zero budget as a change to $0", async () => {
    // An ABO campaign reports null at campaign level and a campaign mid-edit can report
    // 0. Writing either into the plan would wipe the budget every downstream read uses.
    const planRow = CBO_PLAN();
    for (const dailyBudget of [null, 0, undefined]) {
      const out = await reconcilePlanBudgets(client(), {
        planRow, metaCampaignId: "120c", campaignDetail: { dailyBudget },
      });
      expect(out.reconciled).toBe(0);
    }
    expect(planRow.plan_data.campaigns[0].budget_cents).toBe(5000);
  });

  it("reconciles ABO budgets on the ad sets, which the old version could not", async () => {
    const planRow = {
      id: "plan2",
      plan_data: {
        campaigns: [{
          meta_campaign_id: "120c",
          ad_sets: [
            { meta_adset_id: "as1", budget_cents: 3000 },
            { meta_adset_id: "as2", budget_cents: 2000 },
          ],
        }],
      },
    };
    const out = await reconcilePlanBudgets(client(), {
      planRow,
      metaCampaignId: "120c",
      campaignDetail: { dailyBudget: null }, // ABO: no campaign-level budget
      adSetSummaries: [
        { id: "as1", name: "Broad", dailyBudget: 4500 },
        { id: "as2", name: "Lookalike", dailyBudget: 2000 }, // unchanged
      ],
    });

    expect(out.reconciled).toBe(1);
    expect(planRow.plan_data.campaigns[0].ad_sets[0].budget_cents).toBe(4500);
    expect(planRow.plan_data.campaigns[0].ad_sets[1].budget_cents).toBe(2000);
    expect(out.changes[0]).toMatchObject({ level: "adset", id: "as1" });
  });

  it("does nothing for a campaign with no plan", async () => {
    // Imported campaigns have no plan row, and that must not be an error path.
    const out = await reconcilePlanBudgets(client(), {
      planRow: null, metaCampaignId: "120c", campaignDetail: { dailyBudget: 9000 },
    });
    expect(out.reconciled).toBe(0);
  });

  it("does not invent a budget the plan never recorded", async () => {
    // No planned figure means nothing drifted — there is no "from" to change.
    const planRow = { id: "p", plan_data: { campaigns: [{ meta_campaign_id: "120c" }] } };
    const out = await reconcilePlanBudgets(client(), {
      planRow, metaCampaignId: "120c", campaignDetail: { dailyBudget: 9000 },
    });
    expect(out.reconciled).toBe(0);
    expect(planRow.plan_data.campaigns[0].budget_cents).toBeUndefined();
  });
});
