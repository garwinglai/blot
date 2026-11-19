import { describe, it, expect } from "vitest";
import { untrueOnly } from "../judgeClaims";

// Owner dogfood 2026-11-18: a claim the judge cleared ("No problem.") was counted as a fault.
describe("only an untrue claim is a problem", () => {
  it("drops a claim the judge cleared, keeps one it caught", () => {
    const out = untrueOnly([
      { n: 1, problems: [{ claim: "14-day trial", why: "the owner said it in this chat", untrue: false }] },
      { n: 2, problems: [{ claim: "27x less", why: "no figure on file", untrue: true }, { claim: "$59", why: "the price on file", untrue: false }] },
    ]);
    expect(out).toEqual([{ n: 2, problems: ['"27x less": no figure on file'] }]);
  });
});
