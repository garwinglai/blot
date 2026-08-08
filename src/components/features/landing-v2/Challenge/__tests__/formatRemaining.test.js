import { describe, it, expect } from "vitest";
import { formatRemaining } from "../ChallengeCountdown";

const MIN = 60000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe("formatRemaining", () => {
  it("shows days and hours while there's a while to go", () => {
    expect(formatRemaining(3 * DAY)).toBe("3d 0h");
    expect(formatRemaining(2 * DAY + 14 * HOUR + 30 * MIN)).toBe("2d 14h");
  });

  it("drops to hours and minutes inside the last day", () => {
    expect(formatRemaining(23 * HOUR + 59 * MIN)).toBe("23h 59m");
    expect(formatRemaining(HOUR)).toBe("1h 0m");
  });

  it("shows minutes inside the last hour", () => {
    expect(formatRemaining(59 * MIN)).toBe("59m");
    // Never "0m" while time remains — it would read as already over.
    expect(formatRemaining(30000)).toBe("1m");
  });

  it("renders nothing once the window has closed", () => {
    expect(formatRemaining(0)).toBe(null);
    expect(formatRemaining(-HOUR)).toBe(null);
  });
});
