import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { runPlanEval } from "../runners/runPlanEval";
import {
  contextSnapshotFromProfile, workingDraftFromProfile, statedIntentFromProfile,
} from "../runners/profileToStrategistInput";
import profile from "../profiles/skincare-dtc-50day.json";

/**
 * ## ⚠️ THE RUNNER USED TO GRADE THE FIXTURE AGAINST ITSELF
 *
 * Its "plan output" was built out of the profile — the profile's declared intent, and
 * `expected_angles`, which are hand-written in the profile JSON. Every check compared a
 * fixture to itself, every profile passed, and the plan pipeline was never invoked. A
 * suite that cannot fail is worse than no suite.
 */
describe("what a keyless run reports", () => {
  const saved = {};
  beforeEach(() => {
    saved.anthropic = process.env.ANTHROPIC_API_KEY;
    saved.openrouter = process.env.OPENROUTER_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
  });
  afterEach(() => {
    if (saved.anthropic) process.env.ANTHROPIC_API_KEY = saved.anthropic;
    if (saved.openrouter) process.env.OPENROUTER_API_KEY = saved.openrouter;
  });

  /**
   * ⚠️ null, NOT true. "Nothing ran" is not "everything passed", and reporting the second
   * is exactly the green light nobody earned.
   */
  it("says it was skipped and refuses to claim a pass", async () => {
    const out = await runPlanEval({ profile });
    expect(out.skipped).toBe("no_api_key");
    expect(out.summary.passed_overall).toBeNull();
    expect(out.checks).toEqual([]);
    expect(out.judges).toEqual([]);
  });

  it("still names which profile it could not grade", async () => {
    const out = await runPlanEval({ profile });
    expect(out.profile_id).toBe(profile.id);
    expect(out.runner).toBe("plan");
  });
});

/**
 * The adapter is the piece that was missing: the strategist entrypoint has always been
 * invocable without a database, but nothing translated an eval profile into its shape.
 */
describe("turning a profile into strategist input", () => {
  it("carries the business the strategist has to be specific about", () => {
    const cs = contextSnapshotFromProfile(profile);
    expect(cs.business.name).toBe("Acme Skincare");
    expect(cs.business.industry).toBe("beauty_personal_care");
    expect(cs.business.aov_cents).toBe(4800);
    expect(cs.business.margin_pct).toBe(60);
    expect(cs.business.products[0].id).toBe("p1");
  });

  it("carries the money and the geo the owner declared", () => {
    const wd = workingDraftFromProfile(profile);
    expect(wd.user_inputs.budget_intent.amount_cents).toBe(5000);
    expect(wd.user_inputs.budget_intent.period).toBe("daily");
    expect(wd.user_inputs.geo_intent.country).toBe("US");
    expect(wd.user_inputs.product_id_choice).toBe("p1");
  });

  /**
   * ⚠️ NO COHORT UNLESS THE PROFILE SAYS SO. `has_cohort` decides whether a retention arm
   * is even proposable, so defaulting it true would grade a structure the business cannot
   * run.
   */
  it("does not invent a customer cohort", () => {
    const cs = contextSnapshotFromProfile(profile);
    expect(cs.business.has_cohort).toBe(false);
    expect(workingDraftFromProfile(profile).user_inputs.customer_list_choice).toBe("cold_prospecting");
  });

  it("finds a cohort when the profile carries one", () => {
    const withCohort = { ...profile, cohort: { size: 1450, repeat_rate: 0.34 } };
    expect(contextSnapshotFromProfile(withCohort).business.has_cohort).toBe(true);
    expect(workingDraftFromProfile(withCohort).user_inputs.customer_list_choice).toBe("cohort");
  });

  /**
   * ⚠️ A STATED INTENT IS A DIFFERENT TEST. An objective the owner demanded must be
   * honoured-but-advised; one the strategist picks freely is graded on the pick. Passing
   * the profile's expected objective as though the owner asked for it would collapse
   * every fixture into the first case and hide the second entirely.
   */
  it("reports no stated intent unless the owner actually asked", () => {
    expect(statedIntentFromProfile(profile)).toBeNull();
    const asked = { ...profile, intent: { ...profile.intent, owner_asked_for: { objective: "OUTCOME_LEADS" } } };
    expect(statedIntentFromProfile(asked).objective).toBe("OUTCOME_LEADS");
  });

  it("leaves absent facts null rather than filling them in", () => {
    const bare = { id: "x", label: "x", business: { industry: "other" }, intent: {} };
    const cs = contextSnapshotFromProfile(bare);
    expect(cs.business.aov_cents).toBeNull();
    expect(cs.business.products).toEqual([]);
    expect(cs.meta.pixel_id).toBeNull();
  });
});
