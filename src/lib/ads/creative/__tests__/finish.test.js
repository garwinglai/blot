import { describe, it, expect } from "vitest";
import {
  FINISHES,
  FINISH_IDS,
  FINISH_BANDS,
  DEFAULT_FINISH_BAND,
  finishBandForAwareness,
  resolveFinish,
  partitionFinishesByAwareness,
  renderFinishMenu,
  FINISH_MISFIT_REASON,
} from "../finish";
import { AWARENESS_STAGES } from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";

describe("the finish menu", () => {
  it("every finish has an id, a label, a user-facing blurb and a direction", () => {
    for (const f of FINISHES) {
      expect(f.id).toBeTruthy();
      expect(f.label).toBeTruthy();
      expect(f.blurb).toBeTruthy();
      expect(f.direction.length).toBeGreaterThan(40);
    }
  });

  // ⚠️ POSITIVE PHRASING ONLY. A named exclusion is still a named thing and
  // diffusion models draw it — the measured lesson that put "no generic person at a
  // laptop" in the SaaS craft line and produced a person at a laptop.
  it("no direction names something to avoid", () => {
    const forbidden = /\b(no|not|never|avoid|without|don't|dont)\b/i;
    for (const f of FINISHES) {
      expect(forbidden.test(f.direction), `${f.id} phrases a prohibition`).toBe(false);
    }
  });

  // ⚠️ CRAFT, NOT SUBJECT. CRAFT_BY_TYPE.saas once opened "Real photographic
  // hardware — an actual screen, laptop or phone" and put a laptop in every software
  // ad this repo produced. A finish must never name a thing to put in the frame.
  it("no direction names a subject", () => {
    const subjects = /\b(laptop|phone|screen|desk|person|people|office|product shot|hands)\b/i;
    for (const f of FINISHES) {
      expect(subjects.test(f.direction), `${f.id} names a subject`).toBe(false);
    }
  });
});

describe("awareness bands", () => {
  it("every stage has a band of real finish ids", () => {
    for (const stage of AWARENESS_STAGES) {
      const band = finishBandForAwareness(stage);
      expect(band.length).toBeGreaterThan(0);
      for (const id of band) expect(FINISH_IDS).toContain(id);
    }
  });

  // ⚠️⚠️ THE POINT OF THE FILE. "Everything comes back too cinematic" is this line.
  // The produced look stays available and stops being what you get by default.
  it("the produced look is reachable from most_aware only", () => {
    for (const stage of AWARENESS_STAGES) {
      const has = finishBandForAwareness(stage).includes("campaign");
      expect(has, `${stage} should ${stage === "most_aware" ? "" : "not "}reach campaign`)
        .toBe(stage === "most_aware");
    }
  });

  it("an unknown or missing awareness falls to the safe middle, never the produced look", () => {
    expect(finishBandForAwareness(null)).toEqual(DEFAULT_FINISH_BAND);
    expect(finishBandForAwareness("made_up")).toEqual(DEFAULT_FINISH_BAND);
    expect(DEFAULT_FINISH_BAND).not.toContain("campaign");
  });

  it("cold readers get the finishes that look like life", () => {
    expect(FINISH_BANDS.unaware).toContain("phone_shot");
    expect(FINISH_BANDS.unaware).not.toContain("studio");
  });
});

/**
 * ⚠️ THE USER-PICK CASES ARE GONE, and so is the surface they tested. The Creative Studio
 * was the only thing that could pass `requested`; it has been deleted, so that branch had
 * no caller and `FINISH_AUTO` shaped a dropdown nothing rendered. What survives here is the
 * half that still does work: a deterministic STARTING POINT that spreads a cohort.
 */
describe("resolveFinish, now a starting point rather than the decision", () => {
  it("rotates within the band so a set is not one finish repeated", () => {
    const band = FINISH_BANDS.solution_aware;
    const got = band.map((_, i) => resolveFinish({ awareness: "solution_aware", adIndex: i }).id);
    expect(new Set(got).size).toBe(band.length);
  });

  // Same contract as registerForAdIndex and techniqueForAdIndex: a retry of ad 3
  // returns ad 3's picture, not a new one.
  it("is deterministic on adIndex, so a retry re-rolls the same finish", () => {
    const a = resolveFinish({ awareness: "problem_aware", adIndex: 7 });
    const b = resolveFinish({ awareness: "problem_aware", adIndex: 7 });
    expect(a.id).toBe(b.id);
  });

  it("survives a junk adIndex", () => {
    for (const adIndex of [-1, 1.5, NaN, null, undefined, "3"]) {
      expect(FINISH_IDS).toContain(resolveFinish({ awareness: "unaware", adIndex }).id);
    }
  });
});

/**
 * THE MENU. Until 2026-09-08 exactly one finish reached the brief and nobody chose it: the
 * user surface was deleted so `requested` was always null, and a chat one-off always runs at
 * adIndex 0 so the rotation was a constant. Five finishes existed, three were reachable, and
 * `studio` and `campaign` were reachable by nothing at all.
 *
 * The pick now belongs to the model that can see the product, on the same contract the shot
 * menu already has: nothing removed, misfits shown WITH the reason, rotation demoted to a
 * starting point.
 */
describe("partitionFinishesByAwareness", () => {
  it("never removes a finish — every one is either a fit or a stretch", () => {
    for (const stage of AWARENESS_STAGES) {
      const { fits, stretch } = partitionFinishesByAwareness(stage);
      expect(fits.length + stretch.length).toBe(FINISHES.length);
      expect(fits.length).toBeGreaterThan(0);
    }
  });

  it("puts the produced look out of reach of a cold reader without deleting it", () => {
    const { fits, stretch } = partitionFinishesByAwareness("unaware");
    expect(fits.map((f) => f.id)).not.toContain("campaign");
    expect(stretch.map((f) => f.id)).toContain("campaign");
  });

  it("carries a reason for every stage, because the reason is what replaced the wall", () => {
    for (const stage of AWARENESS_STAGES) {
      expect(partitionFinishesByAwareness(stage).reason).toBeTruthy();
      expect(FINISH_MISFIT_REASON[stage]).toBeTruthy();
    }
  });

  it("treats an unknown awareness as everything fitting, never as everything blocked", () => {
    const { fits, stretch, reason } = partitionFinishesByAwareness(null);
    expect(fits).toHaveLength(FINISHES.length);
    expect(stretch).toHaveLength(0);
    expect(reason).toBeNull();
  });
});

describe("renderFinishMenu", () => {
  it("lists EVERY finish and its own direction, so any of them is reachable", () => {
    const block = renderFinishMenu({ awareness: "unaware" });
    for (const f of FINISHES) expect(block).toContain(f.id);
    // The direction is what the art director writes the scene to; an id alone says nothing.
    expect(block).toContain("Flat available light");
  });

  it("prints the reason a stretch is a stretch", () => {
    const block = renderFinishMenu({ awareness: "unaware" });
    expect(block).toContain(FINISH_MISFIT_REASON.unaware);
  });

  it("names the rotation as a starting point, not an order", () => {
    const block = renderFinishMenu({
      awareness: "solution_aware",
      startingPoint: resolveFinish({ awareness: "solution_aware", adIndex: 1 }),
    });
    expect(block).toContain("starting point, not an order");
    expect(block).toContain("editorial");
  });

  it("avoids the phrase that already means the assigned register", () => {
    // ⚠️ awareness.test.js asserts the brief says nothing about a "slot in the set" when no
    // register was assigned. Reusing that phrase for the light gave one wording two meanings.
    const block = renderFinishMenu({
      awareness: "solution_aware",
      startingPoint: resolveFinish({ awareness: "solution_aware" }),
    });
    expect(block).not.toContain("slot in the set");
  });

  it("drops the starting-point line when there is none", () => {
    expect(renderFinishMenu({ awareness: "unaware" })).not.toContain("starting point, not an order");
  });
});
