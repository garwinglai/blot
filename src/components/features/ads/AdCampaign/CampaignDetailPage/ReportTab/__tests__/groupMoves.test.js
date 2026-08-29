import { describe, it, expect } from "vitest";
import { groupMoves } from "../ReportMoves";

const move = (id, group, rank) => ({ id, priority_rank: rank, signal_data: group ? { group_id: group } : {} });

describe("groupMoves — linked moves take one slot on the board", () => {
  it("collapses members sharing a group_id into a single entry", () => {
    const out = groupMoves([move("a", "pool", 3), move("b", "pool", 1), move("c", null, 2)]);
    expect(out).toHaveLength(2);
    const linked = out.find((e) => e._type === "linked");
    expect(linked.members.map((m) => m.id).sort()).toEqual(["a", "b"]);
    expect(out.find((e) => e._type === "move").data.id).toBe("c");
  });

  it("ranks a group by its BEST member, not its lead or its worst", () => {
    // Otherwise a group whose second step ranked 7th sinks below a lone card, which
    // misstates what the owner should handle first.
    const linked = groupMoves([move("a", "pool", 9), move("b", "pool", 1)]).find((e) => e._type === "linked");
    expect(linked.data.priority_rank).toBe(1);
  });

  it("degrades a group of one to a plain card", () => {
    // The guard withholds incomplete groups at creation, but a member can be dismissed
    // or cleared later — and a "both steps go together" card listing one step is nonsense.
    const out = groupMoves([move("a", "pool", 1)]);
    expect(out).toHaveLength(1);
    expect(out[0]._type).toBe("move");
  });

  it("keeps two different groups apart", () => {
    const out = groupMoves([move("a", "x", 1), move("b", "x", 2), move("c", "y", 3), move("d", "y", 4)]);
    expect(out.filter((e) => e._type === "linked")).toHaveLength(2);
  });

  it("passes ungrouped moves through untouched", () => {
    const out = groupMoves([move("a", null, 1), move("b", null, 2)]);
    expect(out.every((e) => e._type === "move")).toBe(true);
  });
});
