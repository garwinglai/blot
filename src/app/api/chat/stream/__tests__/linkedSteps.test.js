import { describe, it, expect } from "vitest";
import { buildLinkedStepsDirective, collectGroupSteps } from "../linkedSteps";

const step = (o) => ({ status: "pending", entity_type: "adset", ...o });

describe("collectGroupSteps", () => {
  const clicked = step({ action_type: "scale_budget", entity_id: "AS_KEEP", priority_rank: 1, signal_data: { group_id: "pool", title: "Absorb the freed budget" } });
  const sibling = step({ action_type: "kill_adset", entity_id: "AS_CUT", priority_rank: 2, signal_data: { group_id: "pool", title: "Fold up the starved ad set" } });
  const unrelated = step({ action_type: "kill_ad", entity_id: "AD_9", priority_rank: 3, signal_data: { title: "Pause a loser" } });

  it("pulls the clicked row in with its group and orders by rank", () => {
    const out = collectGroupSteps(clicked, [sibling, unrelated]);
    expect(out.map((s) => s.entity_id)).toEqual(["AS_KEEP", "AS_CUT"]);
  });

  it("ignores rows from a different group", () => {
    const other = step({ action_type: "kill_ad", priority_rank: 1, signal_data: { group_id: "elsewhere" } });
    expect(collectGroupSteps(clicked, [other])).toHaveLength(1);
  });

  it("returns nothing for an ungrouped recommendation", () => {
    expect(collectGroupSteps(unrelated, [sibling])).toEqual([]);
  });
});

describe("buildLinkedStepsDirective", () => {
  const pool = [
    step({ action_type: "kill_adset", entity_id: "AS_CUT", signal_data: { title: "Fold up the starved ad set" } }),
    step({ action_type: "scale_budget", entity_id: "AS_KEEP", signal_data: { title: "Move its budget to the survivor" } }),
  ];

  it("hands Blot every step, in order, with what each acts on", () => {
    const d = buildLinkedStepsDirective(pool);
    expect(d).toMatch(/1\. Fold up the starved ad set \(kill_adset on adset AS_CUT\)/);
    expect(d).toMatch(/2\. Move its budget to the survivor \(scale_budget on adset AS_KEEP\)/);
  });

  it("says the steps are one decision and that half is worse than none", () => {
    // This sentence is the whole contract the report card made to the owner.
    expect(buildLinkedStepsDirective(pool)).toMatch(/WORSE than doing none of it/);
    expect(buildLinkedStepsDirective(pool)).toMatch(/Never stop after one step/);
  });

  it("marks an already-executed step so it is never run twice", () => {
    // The owner came back to finish a partly-done group. Re-running step one would be a
    // second real change to a live ad account.
    const partly = [{ ...pool[0], status: "executed" }, pool[1]];
    const d = buildLinkedStepsDirective(partly);
    expect(d).toMatch(/Fold up the starved ad set .*— ALREADY DONE, do not re-run it/);
    expect(d).not.toMatch(/Move its budget to the survivor .*ALREADY DONE/);
  });

  it("says nothing when there is nothing linked", () => {
    // A group of one falls back to the ordinary single-move directive rather than
    // announcing a sequence of one.
    expect(buildLinkedStepsDirective([pool[0]])).toBe("");
    expect(buildLinkedStepsDirective([])).toBe("");
    expect(buildLinkedStepsDirective()).toBe("");
  });
});
