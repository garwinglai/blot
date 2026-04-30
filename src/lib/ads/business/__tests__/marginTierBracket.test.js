import { describe, it, expect } from "vitest";
import { marginTierBracket } from "../marginTierBracket";

describe("marginTierBracket", () => {
  it("≥50 → HIGH", () => {
    expect(marginTierBracket(50)).toBe("HIGH");
    expect(marginTierBracket(75)).toBe("HIGH");
    expect(marginTierBracket(100)).toBe("HIGH");
  });

  it("25–49.99 → MID", () => {
    expect(marginTierBracket(25)).toBe("MID");
    expect(marginTierBracket(35)).toBe("MID");
    expect(marginTierBracket(49.99)).toBe("MID");
  });

  it("<25 → LOW", () => {
    expect(marginTierBracket(24.99)).toBe("LOW");
    expect(marginTierBracket(10)).toBe("LOW");
    expect(marginTierBracket(0)).toBe("LOW");
  });

  it("boundary precision: 49.99 → MID, 50 → HIGH", () => {
    expect(marginTierBracket(49.99)).toBe("MID");
    expect(marginTierBracket(50)).toBe("HIGH");
  });

  it("boundary precision: 24.99 → LOW, 25 → MID", () => {
    expect(marginTierBracket(24.99)).toBe("LOW");
    expect(marginTierBracket(25)).toBe("MID");
  });

  it("null / undefined → null", () => {
    expect(marginTierBracket(null)).toBe(null);
    expect(marginTierBracket(undefined)).toBe(null);
  });

  it("non-numeric / NaN → null", () => {
    expect(marginTierBracket("50")).toBe(null);
    expect(marginTierBracket(NaN)).toBe(null);
    expect(marginTierBracket(Infinity)).toBe(null);
  });

  it("negative → null (invalid input)", () => {
    expect(marginTierBracket(-1)).toBe(null);
    expect(marginTierBracket(-100)).toBe(null);
  });
});
