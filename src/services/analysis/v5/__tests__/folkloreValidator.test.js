import { describe, it, expect, vi } from "vitest";
import { validateFolkloreForUser } from "../folkloreValidator";

const SIX_DAYS_AGO = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString();

function makeAdmin({ findings = [], existing = [], linkedAction = null, postState = null }) {
  const inserts = [];
  return {
    _inserts: inserts,
    from(table) {
      if (table === "diagnosis_results") {
        const b = {
          select() { return b; }, eq() { return b; }, lte() { return b; },
          async in() { return { data: findings, error: null }; },
        };
        return b;
      }
      if (table === "folklore_validation_log") {
        const b = {
          select() { return b; }, eq() { return b; },
          async in() { return { data: existing, error: null }; },
          insert(row) { inserts.push(row); return Promise.resolve({ error: null }); },
        };
        return b;
      }
      if (table === "lifecycle_actions") {
        const b = {
          select() { return b; }, eq() { return b; },
          async maybeSingle() { return { data: linkedAction, error: null }; },
        };
        return b;
      }
      if (table === "campaign_metrics_daily") {
        const b = {
          select() { return b; }, eq() { return b; }, lte() { return b; },
          order() { return b; }, limit() { return b; },
          async maybeSingle() { return { data: postState, error: null }; },
        };
        return b;
      }
      return {};
    },
  };
}

describe("validateFolkloreForUser — master §21", () => {
  it("writes nothing when no LOW/MEDIUM findings exist", async () => {
    const admin = makeAdmin({ findings: [] });
    const r = await validateFolkloreForUser(admin, "u");
    expect(r.written).toBe(0);
  });

  it("idempotent — skips findings already in folklore_validation_log", async () => {
    const findings = [{
      id: "d1", rule_key: "v5f_x", campaign_id: "c", created_at: SIX_DAYS_AGO,
      signal_data: { rule_confidence_at_fire: "LOW", branch_id: "click_failure", observed_pct: 0.5, expected_band: { low_pct: 1.0 } },
    }];
    const admin = makeAdmin({ findings, existing: [{ rule_id: "v5f_x" }] });
    const r = await validateFolkloreForUser(admin, "u");
    expect(r.written).toBe(0);
    expect(admin._inserts).toEqual([]);
  });

  it("writes rule_was_right when linked action verdict=improved", async () => {
    const findings = [{
      id: "d1", rule_key: "v5f_x", campaign_id: "c", created_at: SIX_DAYS_AGO,
      signal_data: { rule_confidence_at_fire: "LOW", branch_id: "click_failure", observed_pct: 0.5, expected_band: { low_pct: 1.0 } },
    }];
    const linkedAction = { id: "a1", signal_data: { outcome: { verdict: "improved" } } };
    const postState = { date: "2026-05-01", ctr_pct: 1.2 };
    const admin = makeAdmin({ findings, linkedAction, postState });
    const r = await validateFolkloreForUser(admin, "u");
    expect(r.written).toBe(1);
    expect(admin._inserts[0].outcome_classification).toBe("rule_was_right");
    expect(admin._inserts[0].user_action_id).toBe("a1");
    expect(admin._inserts[0].rule_id).toBe("click_failure");
  });

  it("writes ambiguous when verdict=neutral or no action linked", async () => {
    const findings = [{
      id: "d1", rule_key: "v5f_x", campaign_id: "c", created_at: SIX_DAYS_AGO,
      signal_data: { rule_confidence_at_fire: "MEDIUM", branch_id: "lp_failure", observed_pct: 70, expected_band: { low_pct: 80 } },
    }];
    const admin = makeAdmin({ findings, postState: { date: "2026-05-01", lpv_per_click_pct: 72 } });
    const r = await validateFolkloreForUser(admin, "u");
    expect(r.written).toBe(1);
    expect(admin._inserts[0].outcome_classification).toBe("ambiguous");
  });

  it("computes deviation_pct from observed vs threshold", async () => {
    const findings = [{
      id: "d1", rule_key: "v5f_x", campaign_id: "c", created_at: SIX_DAYS_AGO,
      signal_data: { rule_confidence_at_fire: "LOW", branch_id: "hook_failure", observed_pct: 20, expected_band: { low_pct: 25 } },
    }];
    const admin = makeAdmin({ findings, postState: { date: "2026-05-01", hook_rate_pct: 22 } });
    await validateFolkloreForUser(admin, "u");
    expect(admin._inserts[0].deviation_pct).toBeCloseTo(-20);
  });
});
