import { describe, it, expect } from "vitest";
import { SYSTEM_PROMPT, __test__ } from "../thresholdGeneratorPrompt";
import { KNOWN_TRIGGERS, KNOWN_TRIGGER_NAMES } from "../thresholdGeneratorSchema";

const { buildUserPrompt } = __test__;

describe("SYSTEM_PROMPT", () => {
  it("mentions 2024+ source freshness rule", () => {
    expect(SYSTEM_PROMPT).toMatch(/2024/);
    expect(SYSTEM_PROMPT).toMatch(/2025/);
  });

  it("explicitly forbids fabrication", () => {
    expect(SYSTEM_PROMPT).toMatch(/do not fabricate|do not invent|decline cleanly/i);
  });

  it("lists trigger-driver context for each known trigger", () => {
    for (const t of KNOWN_TRIGGER_NAMES) {
      expect(SYSTEM_PROMPT).toMatch(new RegExp(t));
    }
  });
});

describe("buildUserPrompt", () => {
  const product = {
    industry: "Skincare",
    type: "physical_product",
    name: "Serum",
    aov_cents: 6000,
    margin_pct: 60,
  };
  const intent = {
    planned_audience_role: "cold",
    planned_optimization_event: "PURCHASE",
    planned_daily_budget_cents: 5000,
    objective: "OUTCOME_SALES",
    current_iso_date: "2026-05-22",
    planned_geo: { countries: ["US"] },
  };

  it("includes product, intent, and requested triggers", () => {
    const prompt = buildUserPrompt({
      product,
      intent,
      triggers: ["fatigue_frequency", "kill_spend_multiplier"],
    });
    expect(prompt).toMatch(/Skincare/);
    expect(prompt).toMatch(/cold/);
    expect(prompt).toMatch(/PURCHASE/);
    expect(prompt).toMatch(/fatigue_frequency/);
    expect(prompt).toMatch(/kill_spend_multiplier/);
  });

  it("includes the aov_bracket derived from aov_cents", () => {
    const prompt = buildUserPrompt({ product, intent, triggers: ["fatigue_frequency"] });
    expect(prompt).toMatch(/25_75/);
  });

  it("includes per-trigger description from KNOWN_TRIGGERS", () => {
    const prompt = buildUserPrompt({ product, intent, triggers: ["fatigue_frequency"] });
    const desc = KNOWN_TRIGGERS.fatigue_frequency.description.slice(0, 30);
    expect(prompt).toMatch(new RegExp(desc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  });

  it("notes the number of requested triggers", () => {
    const prompt = buildUserPrompt({ product, intent, triggers: ["fatigue_frequency", "kill_spend_multiplier", "scale_roas_floor"] });
    expect(prompt).toMatch(/3 requested triggers/i);
  });
});
