import { describe, it, expect } from "vitest";
import { buildAnglesFromExperiments } from "../buildAnglesFromExperiments";

const PLAN_BASE = {
  plan_version: "5.0",
  version: 3,
  test_structure: {
    structure_option: "A_multi_ad_single_adset",
    angles_planned: 2,
    angles_under_test: [],
  },
  audit_log: [],
};

const EXPERIMENTS = [
  { id: "exp_a", angle_id: "speed_focused" },
  { id: "exp_b", angle_id: "social_proof" },
];

const ADS = [
  { id: "ad_1", experiment_id: "exp_a" },
  { id: "ad_2", experiment_id: "exp_a" },
  { id: "ad_3", experiment_id: "exp_b" },
];

describe("buildAnglesFromExperiments", () => {
  it("populates angles_under_test with one entry per experiment", () => {
    const out = buildAnglesFromExperiments({
      planData: PLAN_BASE,
      experiments: EXPERIMENTS,
      generatedAds: ADS,
    });
    expect(out.test_structure.angles_under_test).toHaveLength(2);
    expect(out.test_structure.angles_under_test[0]).toMatchObject({
      angle_id: "speed_focused",
      ads_assigned: 2,
      hypothesis: "",
      source: "launch",
    });
    // The launch rows' ids are local to one push, so they are not saved onto the plan.
    expect(out.test_structure.angles_under_test[0]).not.toHaveProperty("experiment_id");
    expect(out.test_structure.angles_under_test[1].ads_assigned).toBe(1);
  });

  it("populates hypothesis from hypothesisByAngle map when provided", () => {
    const out = buildAnglesFromExperiments({
      planData: PLAN_BASE,
      experiments: EXPERIMENTS,
      generatedAds: ADS,
      hypothesisByAngle: {
        speed_focused: "Whether speed-of-results beats benefit framing for this audience",
      },
    });
    expect(out.test_structure.angles_under_test[0].hypothesis).toBe(
      "Whether speed-of-results beats benefit framing for this audience",
    );
    expect(out.test_structure.angles_under_test[1].hypothesis).toBe("");
  });

  it("preserves prior hypothesis when re-run without a fresh map", () => {
    // Simulates push-time backfill after approve-creatives already populated.
    const populatedPlan = {
      ...PLAN_BASE,
      test_structure: {
        ...PLAN_BASE.test_structure,
        angles_under_test: [
          { angle_id: "speed_focused", hypothesis: "Whether speed messaging wins" },
          { angle_id: "social_proof", hypothesis: "Whether reviews beat features" },
        ],
      },
    };
    const out = buildAnglesFromExperiments({
      planData: populatedPlan,
      experiments: EXPERIMENTS,
      generatedAds: ADS,
    });
    expect(out.test_structure.angles_under_test[0].hypothesis).toBe(
      "Whether speed messaging wins",
    );
    expect(out.test_structure.angles_under_test[1].hypothesis).toBe(
      "Whether reviews beat features",
    );
  });

  it("fresh map wins over prior hypothesis on re-run", () => {
    const populatedPlan = {
      ...PLAN_BASE,
      test_structure: {
        ...PLAN_BASE.test_structure,
        angles_under_test: [{ angle_id: "speed_focused", hypothesis: "Old framing" }],
      },
    };
    const out = buildAnglesFromExperiments({
      planData: populatedPlan,
      experiments: EXPERIMENTS,
      generatedAds: ADS,
      hypothesisByAngle: { speed_focused: "New framing" },
    });
    expect(out.test_structure.angles_under_test[0].hypothesis).toBe("New framing");
  });

  it("bumps version and appends an audit_log entry", () => {
    const out = buildAnglesFromExperiments({
      planData: PLAN_BASE,
      experiments: EXPERIMENTS,
      generatedAds: ADS,
      hypothesisByAngle: { speed_focused: "x" },
    });
    expect(out.version).toBe(4);
    expect(out.audit_log).toHaveLength(1);
    expect(out.audit_log[0]).toMatchObject({
      type: "angle_backfill",
      version_after: 4,
      angle_count: 2,
      ad_count: 3,
      hypothesis_generated: true,
    });
  });

  it("audit entry flags hypothesis_generated false when no map provided", () => {
    const out = buildAnglesFromExperiments({
      planData: PLAN_BASE,
      experiments: EXPERIMENTS,
      generatedAds: ADS,
    });
    expect(out.audit_log[0].hypothesis_generated).toBe(false);
  });

  it("returns planData unchanged when test_structure is missing", () => {
    const noTestStructure = { plan_version: "5.0", version: 1 };
    expect(buildAnglesFromExperiments({
      planData: noTestStructure,
      experiments: EXPERIMENTS,
      generatedAds: ADS,
    })).toEqual(noTestStructure);
  });

  it("handles empty experiments without crashing", () => {
    const out = buildAnglesFromExperiments({
      planData: PLAN_BASE,
      experiments: [],
      generatedAds: [],
    });
    expect(out.test_structure.angles_under_test).toEqual([]);
  });
});
