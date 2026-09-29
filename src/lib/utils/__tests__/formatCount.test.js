import { describe, it, expect } from "vitest";
import { formatCount } from "../formatting";

describe("formatCount", () => {
  it("keeps hundreds, then shortens the common way", () => {
    expect(formatCount(842)).toBe("842");
    expect(formatCount(999)).toBe("999");
    expect(formatCount(1000)).toBe("1k");
    expect(formatCount(1048)).toBe("1k");
    expect(formatCount(1500)).toBe("1.5k");
    expect(formatCount(1750)).toBe("1.8k");
    expect(formatCount(9960)).toBe("10k");
    expect(formatCount(17996)).toBe("18k");
    expect(formatCount(490596)).toBe("491k");
    expect(formatCount(999600)).toBe("1m");
    expect(formatCount(1000000)).toBe("1m");
    expect(formatCount(1500000)).toBe("1.5m");
    expect(formatCount(2549999)).toBe("2.5m");
    expect(formatCount(10400000)).toBe("10m");
  });

  it("is empty for a count that is not a number", () => {
    expect(formatCount(undefined)).toBe("");
  });
});
