import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { ARRIVED, LEAD_STAGES, furthestStage, stageIndex } from "../leadStages";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("stage ordering", () => {
  it("puts arrived before everything, because it is the top of the funnel", () => {
    for (const stage of LEAD_STAGES.filter((s) => s !== ARRIVED)) {
      expect(stageIndex(ARRIVED)).toBeLessThan(stageIndex(stage));
    }
  });

  it("keeps the flow's own order", () => {
    expect(LEAD_STAGES).toEqual([
      "arrived",
      "identify",
      "confirm_site",
      "analyzing",
      "done",
      "signup",
    ]);
  });

  it("sorts an unknown stage to the front rather than throwing", () => {
    expect(stageIndex("something-a-newer-deploy-writes")).toBe(0);
    expect(() => stageIndex(undefined)).not.toThrow();
  });

  it("furthestStage never moves someone backwards", () => {
    expect(furthestStage("done", "identify")).toBe("done");
    expect(furthestStage("identify", "done")).toBe("done");
    expect(furthestStage(ARRIVED, "identify")).toBe("identify");
  });
});

/**
 * ⚠️ THIS IS THE TEST THAT STOPS PAGE VIEWS BILLING A VISITOR'S RATE LIMIT.
 *
 * `arrived` rows are written when somebody merely loads /start. countRecentLeads
 * is what the per-IP limit reads, so if it goes back to counting every row, three
 * refreshes of an empty form would refuse to let a real person start at all —
 * with a message telling them they had already started several. The bug would
 * only ever show up in production, for strangers, silently.
 *
 * The guarantee has two halves and both are checked here, because either one
 * alone is broken: not counting arrived rows is only SAFE while the route
 * re-meters a row on the way out of `arrived`.
 */
describe("arrived rows and the rate limit", () => {
  const store = read("../leadStore.js");
  const route = read("../../../app/api/onboarding/lead/route.js");

  it("countRecentLeads counts only rows that asked for a crawl", () => {
    const fn = store.slice(store.indexOf("export async function countRecentLeads"));
    const body = fn.slice(0, fn.indexOf("\n}"));
    expect(body).toContain('.not("website_url", "is", null)');
  });

  it("the route meters a lead that has no website_url yet", () => {
    expect(route).toContain("if (!existing.website_url) {");
    const guard = route.slice(route.indexOf("if (!existing.website_url) {"));
    expect(guard.slice(0, 160)).toContain("overLimit(ipHash)");
  });

  it("still lets a typo correction through free", () => {
    // A row that already has a website_url was counted when it was created.
    // Charging it again is the bug the existing-cookie branch exists to avoid, so
    // the ONLY overLimit call inside this branch is the one behind the
    // no-website-yet guard checked above.
    const branch = route.slice(route.indexOf("const existingToken = readLeadToken(request)"));
    const inBranch = branch.slice(0, branch.indexOf("RESUME BEFORE CREATE"));
    expect(inBranch.match(/overLimit\(/g) || []).toHaveLength(1);
    // And the correction is still detected off the row's stored address.
    expect(inBranch).toContain("existing.website_url !== websiteUrl");
  });

  /**
   * ⚠️ /prefetch CAN PUT AN IDENTITY ON A ROW THAT HAS NO website_url YET, which
   * is a shape this branch never used to see. It reads the visitor's site while
   * they are still typing their email, so somebody who then edits the domain
   * before submitting arrives here with a read about the address they just
   * corrected away from — and `existing.website_url` is null, so the old test
   * saw no change and kept it. The confirmation card would have shown the wrong
   * business with the right one still loading behind it.
   */
  it("clears a warmed identity that is about a different address", () => {
    const branch = route.slice(route.indexOf("const existingToken = readLeadToken(request)"));
    const inBranch = branch.slice(0, branch.indexOf("RESUME BEFORE CREATE"));
    expect(inBranch).toContain("existing.identity.source_url !== websiteUrl");
    // And clearing it is what siteChanged does.
    expect(inBranch).toContain("siteChanged ? { identity: null");
  });
});

describe("the arrive route", () => {
  const route = read("../../../app/api/onboarding/arrive/route.js");

  it("writes the arrived stage, not the default", () => {
    expect(route).toContain("stage: ARRIVED");
  });

  it("sets ip_hash, which the rate limit will need later", () => {
    // updateLead's whitelist cannot write ip_hash, so a row that arrives
    // without one can never be counted against its origin again.
    expect(route).toContain("ipHash: hashIp(clientIp(request))");
  });

  it("never mints a second row for a visitor who already has one", () => {
    expect(route).toContain("readLeadToken(request)");
    expect(route).toContain("created: false");
  });

  it("passes no email or website, so it cannot start an analysis", () => {
    const call = route.slice(route.indexOf("await createLead("));
    expect(call.slice(0, 200)).not.toContain("email:");
    expect(call.slice(0, 200)).not.toContain("websiteUrl:");
  });
});
