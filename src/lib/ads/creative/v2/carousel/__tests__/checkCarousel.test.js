import { describe, it, expect } from "vitest";

describe("one fault said once for the set (carousel round 3)", async () => {
  const { onceForTheSet } = await import("../checkCarousel");
  it("joins the same fault on several cards, and keeps different ones apart", () => {
    const four = (n) => `${n} says "four", a count nothing about this business gives. Use a number it has, or make the point without one.`;
    expect(onceForTheSet([four(2), four(3), four(4), "1's hook is too long."])).toEqual([
      `2, 3, 4 says "four", a count nothing about this business gives. Use a number it has, or make the point without one.`,
      "1's hook is too long.",
    ]);
    expect(onceForTheSet(["2's picture shows a grid.", "3's picture shows a grid."])).toEqual(["2, 3's picture shows a grid."]);
  });
});
