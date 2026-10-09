import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { CONFIRMED_STAGES, leadPhase, progressWithFailedStart, FAILED_START_STATUS } from "@/lib/onboarding/leadPhase";

const leadFlow = readFileSync(
  join(process.cwd(), "src/components/features/onboarding/LeadFlow/LeadFlow.jsx"),
  "utf8",
);

/**
 * Nothing reaches the conversation until the visitor confirms their site.
 *
 * The phase rule lists the stages after confirmation instead of excluding
 * confirm_site, so any other stage falls back to the confirmation card.
 *
 * Structural, because vitest runs `environment: "node"` with no React testing
 * library to drive the phase through a render.
 */
describe("the conversation cannot open before the site is confirmed", () => {
  const submitted = { identity: { name: "X" }, websiteUrl: "https://x.com", email: "a@x.com" };

  it("names the stages that come AFTER confirmation rather than excluding one", () => {
    expect(CONFIRMED_STAGES).toEqual(expect.arrayContaining(["analyzing", "done"]));
    // `identify` and `confirm_site` both precede the visitor saying yes.
    expect(CONFIRMED_STAGES).not.toContain("confirm_site");
    expect(CONFIRMED_STAGES).not.toContain("identify");
    expect(leadFlow).toContain("leadPhase(lead)");
  });

  it("falls back to the confirmation card, never to the conversation", () => {
    expect(leadPhase({ ...submitted, stage: "identify" })).toBe("confirm");
    expect(leadPhase({ ...submitted, stage: "something_new" })).toBe("confirm");
    expect(leadPhase({ ...submitted, stage: "analyzing" })).toBe("working");
  });

  it("keeps a prefetched identity on the form until step 1 is submitted", () => {
    // The 2026-10-09 row: /prefetch wrote an identity, the submit never landed,
    // and the confirm card started an analysis the route refused with a 400.
    const prefetched = { identity: { source_url: "https://x.com/" }, websiteUrl: null, email: null };
    expect(leadPhase({ ...prefetched, stage: "arrived" })).toBe("start");
    expect(leadPhase({ ...prefetched, stage: "analyzing" })).toBe("start");
    expect(leadPhase(null)).toBe("start");
  });

  it("shows a refused start as a failed step, not a checklist that spins forever", () => {
    const shown = progressWithFailedStart({ status: "error", progress: [] });
    expect(shown).toEqual([expect.objectContaining({ step: "crawl", failed: true, status: FAILED_START_STATUS })]);
    const live = [{ step: "crawl", done: true }];
    expect(progressWithFailedStart({ status: "error", progress: live })).toBe(live);
    expect(progressWithFailedStart({ status: "streaming", progress: [] })).toEqual([]);
    expect(leadFlow).toContain("progress={progressWithFailedStart(analysis)}");
  });

  it("does not re-identify a resumed lead that already knows the site", () => {
    // The resume lookup is bounded to the same email AND website, so the stored
    // identity is about the site just typed. Re-reading it would rewind the stage.
    expect(leadFlow).toContain("created.resumed && created.lead?.identity");
  });
});
