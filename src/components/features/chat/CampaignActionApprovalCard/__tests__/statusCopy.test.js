import { describe, it, expect } from "vitest";
import { statusVerb, statusSummary } from "../statusCopy";

describe("statusCopy", () => {
  it("names what is being paused or turned on", () => {
    expect(statusVerb("resume", "ad")).toBe("Turn this ad back on");
    expect(statusVerb("resume", "campaign")).toBe("Resume this campaign");
    expect(statusVerb("pause", "adset")).toBe("Pause this ad set");
  });

  it("never promises delivery while a parent is still paused", () => {
    expect(statusSummary("resume", "ad", "campaign")).toBe("Turns this ad on. It stays off until the campaign is on too.");
    expect(statusSummary("resume", "ad", null)).toBe("This ad starts delivering again.");
  });
});
