import { describe, it, expect } from "vitest";
import { buildPageSection } from "../pageSection";

// Dogfood 2026-11-01: a reused check's speed went out as a fix-before-launch without its date.
describe("a landing page read", () => {
  it("carries the day it was read", () => {
    const page = buildPageSection({ url: "https://blot.dev", audit: { status: "ok", created_at: "2026-10-08T15:00:00Z", speed: { paid: { lab: { largest_contentful_paint_ms: 4400 } } } } });
    expect(page.checked_on).toBe("Oct 8, 2026");
    expect(page.speed).toMatch(/4\.4s/);
  });
});
