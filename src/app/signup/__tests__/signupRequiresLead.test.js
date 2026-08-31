import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const src = readFileSync(join(process.cwd(), "src/app/signup/page.jsx"), "utf8");
const leadFlow = readFileSync(
  join(process.cwd(), "src/components/features/onboarding/LeadFlow/LeadFlow.jsx"),
  "utf8",
);

/**
 * /start is the onboarding, so /signup cannot be a way around it.
 *
 * ⚠️ SOURCE-TEXT ASSERTIONS, for the same reason claimLanding.test.js uses them:
 * the failure has no wrong output to catch. An account created here without a
 * lead looks perfectly healthy — it just has no website, no brand read and no
 * survey, and no flow left that will ever ask for them.
 */
describe("/signup cannot be entered without a lead", () => {
  it("sends a visitor with no lead to /start", () => {
    expect(src).toContain('redirect(next ? `/start?next=${encodeURIComponent(next)}` : "/start")');
    expect(src).toContain('!usable && params?.fallback !== "1"');
  });

  /**
   * ⚠️ THE TWO HALVES MUST AGREE OR THE OUTAGE PATH IS A REDIRECT LOOP. LeadFlow
   * bounces to /signup when the lead store answers 5xx; /signup bounces back to
   * /start when there is no lead. `fallback=1` is the only thing breaking the
   * cycle, so neither side may drop it without the other.
   */
  it("keeps the outage fallback working in both directions", () => {
    expect(leadFlow).toContain("created.status >= 500");
    expect(leadFlow).toContain("fallback=1");
    expect(src).toContain('params?.fallback !== "1"');
  });

  // 4xx is about what they typed and stays at /start, where they can fix it.
  it("does not hand a 4xx to the fallback", () => {
    const at500 = leadFlow.indexOf("created.status >= 500");
    const setError = leadFlow.indexOf("setError(created.error)");
    expect(at500).toBeGreaterThan(-1);
    expect(setError).toBeGreaterThan(at500);
  });
});
