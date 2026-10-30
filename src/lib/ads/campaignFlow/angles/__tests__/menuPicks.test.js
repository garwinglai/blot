/**
 * Written ads as numbered concepts, the shape the build reads. The picker that once read them is
 * gone (owner call 2026-10-28); the angles are talked through in chat.
 */
import { describe, it, expect } from "vitest";
import { menuConcepts, ideaConcepts } from "../menuPicks";

const option = (label) => ({
  label, argument: "a", buyer_reason: "b", angle_strategy: "pain", awareness: "problem_aware",
  concepts: [{ hook: `${label} first`, idea: "i" }, { hook: `${label} second`, idea: "i" }],
});
const concepts = menuConcepts(["One", "Two", "Three"].map(option));

describe("written ads as concepts", () => {
  // Owner call 2026-09-29: plain numbers across the whole set, in its order.
  it("are numbered 1, 2, 3 in order, so 4 is the second angle's second ad", () => {
    expect(concepts.map((c) => c.id)).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(concepts[3]).toMatchObject({ angle: "Two", hook: "Two second", angle_index: 1 });
  });

  it("carry a v2 ad's design and draft untouched", () => {
    const v2 = menuConcepts([{ label: "One", concepts: [{ hook: "h", idea: "i", design: { picture: "p" }, draft: { headline: "x" } }] }]);
    expect(v2[0]).toMatchObject({ design: { picture: "p" }, draft: { headline: "x" } });
  });

  it("keeps an owner's idea in their words, written up later", () => {
    expect(ideaConcepts(["a shoe on a wet street"])).toEqual([expect.objectContaining({ id: "o1", idea: "a shoe on a wet street", needs_writing: true, from_owner: true })]);
  });
});
