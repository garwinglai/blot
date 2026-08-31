import { describe, it, expect } from "vitest";
import { markSignup } from "../markSignup";

/**
 * The Meta conversion marker.
 *
 * ⚠️ EVERY CASE HERE IS A REAL DESTINATION /auth/callback PRODUCES. The rule in
 * Events Manager is `URL contains signup=1`, so the only thing that matters is
 * that the parameter survives into the query string of all of them — a marker
 * that lands after a "#", or behind a second "?", is a signup Meta never sees.
 */
describe("markSignup", () => {
  it("marks a bare path", () => {
    expect(markSignup("/onboarding")).toBe("/onboarding?signup=1");
  });

  // The claimed-lead landing, which is most signups now.
  it("adds to an existing query rather than starting a second one", () => {
    expect(markSignup("/home?welcome=1")).toBe("/home?welcome=1&signup=1");
  });

  /**
   * ⚠️ THE CASE THE HOIST WAS FOR. A signup carrying a deep link used to skip
   * the marker entirely; now it lands wherever it was going, counted.
   */
  it("marks an arbitrary next destination", () => {
    expect(markSignup("/ads/123?tab=creative")).toBe("/ads/123?tab=creative&signup=1");
  });

  it("keeps a fragment after the query, not before it", () => {
    expect(markSignup("/home#setup")).toBe("/home?signup=1#setup");
  });

  // Idempotent: re-marking must not produce signup=1&signup=1.
  it("does not double up if the marker is already there", () => {
    expect(markSignup("/home?signup=1")).toBe("/home?signup=1");
  });
});
