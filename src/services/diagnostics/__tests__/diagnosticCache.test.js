import { describe, it, expect, beforeEach } from "vitest";
import { getCached, setCached, memoize, _resetCacheForTests } from "../diagnosticCache";

describe("diagnosticCache — 24h in-memory cache (master §17)", () => {
  beforeEach(() => _resetCacheForTests());

  it("returns null for unset key", () => {
    expect(getCached("nope")).toBeNull();
  });

  it("returns set value", () => {
    setCached("k", { x: 1 });
    expect(getCached("k")).toEqual({ x: 1 });
  });

  it("memoize calls producer once for same key", async () => {
    let calls = 0;
    const producer = async () => { calls++; return "v"; };
    expect(await memoize("m", producer)).toBe("v");
    expect(await memoize("m", producer)).toBe("v");
    expect(calls).toBe(1);
  });

  it("memoize segregates by key", async () => {
    const a = await memoize("a", async () => 1);
    const b = await memoize("b", async () => 2);
    expect(a).toBe(1);
    expect(b).toBe(2);
  });
});
