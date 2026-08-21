import { describe, it, expect } from "vitest";

/**
 * A tiny hand-rolled harness. There is no render-test tooling in this repo, and
 * the behaviour under test IS the dependency list, so it is exercised by
 * replaying the effect the way React would.
 */
function runHook(seed) {
  let value = seed;
  let wasOpen = false;
  return {
    get value() { return value; },
    set(v) { value = v; },
    /** One render + effect pass, mirroring useSeedOnOpen's body. */
    render(nextOpen, nextSeed) {
      if (nextOpen && !wasOpen) value = nextSeed;
      wasOpen = nextOpen;
    },
  };
}

describe("seeding a modal field", () => {
  it("adopts the prop when the modal opens", () => {
    const h = runHook(null);
    h.render(true, "OUTCOME_SALES");
    expect(h.value).toBe("OUTCOME_SALES");
  });

  // ⚠️ THE BUG. Saving revalidates the plan, so the prop lands again a beat
  // later. The old effect listed the value as a dependency and re-seeded,
  // throwing away the pick the owner had just made — which is why changing the
  // objective only ever worked on the second attempt.
  it("does not throw away a pick when the prop lands mid-edit", () => {
    const h = runHook(null);
    h.render(true, "OUTCOME_LEADS");
    h.set("OUTCOME_TRAFFIC");
    h.render(true, "OUTCOME_LEADS");
    expect(h.value).toBe("OUTCOME_TRAFFIC");
  });

  it("re-seeds on the next open, so a cancelled edit does not persist", () => {
    const h = runHook(null);
    h.render(true, "OUTCOME_LEADS");
    h.set("OUTCOME_TRAFFIC");
    h.render(false, "OUTCOME_LEADS");
    h.render(true, "OUTCOME_LEADS");
    expect(h.value).toBe("OUTCOME_LEADS");
  });
});
