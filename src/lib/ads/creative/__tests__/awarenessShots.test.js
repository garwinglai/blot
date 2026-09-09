import { describe, it, expect } from "vitest";
import {
  SHOT_AWARENESS,
  AWARENESS_MISFIT_REASON,
  shotFitsAwareness,
  partitionShotsByAwareness,
  rotatableShotsForAwareness,
} from "../awarenessShots";
import {
  AWARENESS_STAGES,
} from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";
import {
  ALL_REGISTER_NAMES,
  registersForBusinessType,
  registerNamesForBusinessType,
} from "@/lib/ai/agents/blot/creativePhase/generation/businessTypeRegisters";

// The packshot is dropped from registerNamesForBusinessType (it is the deliberate
// exception, never assigned) but IS on the menu registersForBusinessType returns,
// so the union of real names has to include it.
const REAL_NAMES = new Set([
  ...ALL_REGISTER_NAMES,
  ...["ecommerce", "saas", "app", "local_service"].flatMap((t) =>
    registersForBusinessType(t).map((r) => r.split(" - ")[0].trim())),
]);

describe("SHOT_AWARENESS integrity", () => {
  // ⚠️ THE FAILURE THIS CATCHES IS SILENT. A mistyped key looks "unlisted", which
  // degrades to "fits every stage" — so the shot never gets sorted, every ad still
  // renders fine, and nothing anywhere reports a problem.
  it("every key is a register name that really exists", () => {
    for (const name of Object.keys(SHOT_AWARENESS)) {
      expect(REAL_NAMES.has(name), `"${name}" is not a real register name`).toBe(true);
    }
  });

  it("every stage named is a real awareness stage", () => {
    for (const [name, stages] of Object.entries(SHOT_AWARENESS)) {
      expect(stages.length, `${name} has no stages`).toBeGreaterThan(0);
      for (const s of stages) {
        expect(AWARENESS_STAGES, `${name} names unknown stage "${s}"`).toContain(s);
      }
    }
  });

  it("every awareness stage has a misfit reason to show", () => {
    for (const stage of AWARENESS_STAGES) {
      expect(AWARENESS_MISFIT_REASON[stage]).toBeTruthy();
    }
  });

  // The point of the whole file: no business type may end up with an empty or
  // near-empty rotation at any stage, or the ads collapse onto one shot.
  it("every business type has shots at every stage", () => {
    for (const type of ["ecommerce", "saas", "app", "local_service"]) {
      const names = registerNamesForBusinessType(type);
      for (const stage of AWARENESS_STAGES) {
        const pool = rotatableShotsForAwareness(names, stage);
        expect(pool.length, `${type} @ ${stage} has ${pool.length} shots`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  // ⚠️⚠️ THE STATE ALMOST EVERY NEW ADVERTISER IS IN. No review on file, no proof
  // point recorded, no photo of a real person — so the testimonial, proof and person
  // shots are all gated off BEFORE awareness narrows anything. That is the intersection
  // that actually goes thin, and testing the ungated menu would never have found it:
  // ecommerce at most_aware fell to two shots this way.
  it("holds up when every evidence gate is closed, which is the first-run default", () => {
    const shut = { allowPersonIdentity: false, allowTestimonial: false, allowProof: false };
    for (const type of ["ecommerce", "saas", "app", "local_service"]) {
      const names = registerNamesForBusinessType(type, shut);
      for (const stage of AWARENESS_STAGES) {
        const pool = rotatableShotsForAwareness(names, stage);
        expect(pool.length, `${type} @ ${stage} gated: ${pool.length} shots`).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

describe("shotFitsAwareness", () => {
  it("reads the name out of a full register entry, not just a bare name", () => {
    const full = "studio packshot - product alone on a seamless coloured sweep. ONLY when...";
    expect(shotFitsAwareness(full, "most_aware")).toBe(true);
    expect(shotFitsAwareness(full, "unaware")).toBe(false);
  });

  it("reads the name off a {name} object", () => {
    expect(shotFitsAwareness({ name: "studio packshot" }, "unaware")).toBe(false);
  });

  it("an unlisted shot fits every stage", () => {
    for (const stage of AWARENESS_STAGES) {
      expect(shotFitsAwareness("a shot nobody has written yet", stage)).toBe(true);
    }
  });

  it("an unknown awareness fits everything", () => {
    expect(shotFitsAwareness("studio packshot", null)).toBe(true);
    expect(shotFitsAwareness("studio packshot", "made_up")).toBe(true);
  });
});

describe("partitionShotsByAwareness", () => {
  it("with no awareness, everything is a fit and nothing is a stretch", () => {
    const menu = registersForBusinessType("ecommerce");
    const { fits, stretch, reason } = partitionShotsByAwareness(menu, null);
    expect(fits).toEqual(menu);
    expect(stretch).toEqual([]);
    expect(reason).toBeNull();
  });

  // ⚠️ ORDERING, NOT BLOCKING. Losing a shot from the menu entirely is the thing
  // this file must never do — the menu block tells the model it is not a boundary.
  it("keeps every shot, just sorted into two lists", () => {
    const menu = registersForBusinessType("ecommerce");
    const { fits, stretch } = partitionShotsByAwareness(menu, "unaware");
    expect([...fits, ...stretch].sort()).toEqual([...menu].sort());
    expect(stretch.length).toBeGreaterThan(0);
  });

  it("a cold reader does not get the packshot as a fit", () => {
    const { fits, stretch } = partitionShotsByAwareness(
      registersForBusinessType("ecommerce"), "unaware",
    );
    expect(fits.some((r) => r.startsWith("studio packshot"))).toBe(false);
    expect(stretch.some((r) => r.startsWith("studio packshot"))).toBe(true);
  });

  it("a ready-to-buy reader does get the packshot as a fit", () => {
    const { fits } = partitionShotsByAwareness(
      registersForBusinessType("ecommerce"), "most_aware",
    );
    expect(fits.some((r) => r.startsWith("studio packshot"))).toBe(true);
  });

  it("never returns an empty fits list", () => {
    const { fits, stretch } = partitionShotsByAwareness(["only a stretch shot"], "unaware");
    expect(fits.length).toBe(1);
    expect(stretch).toEqual([]);
  });
});
