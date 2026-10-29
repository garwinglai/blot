/**
 * Distinct landing pages are read side by side, a page two ads share is read once, and the
 * owner's "I updated my site" forces fresh reads instead of stored ones.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const { resolvePageAudit, pickCandidates } = vi.hoisted(() => ({ resolvePageAudit: vi.fn(), pickCandidates: vi.fn() }));
vi.mock("../pageAuditStore", () => ({
  resolvePageAudit,
  loadAuditBusiness: async () => null,
  pageKey: (u) => u,
}));
vi.mock("../pageFixTimes", () => ({ loadPageFixTimes: async () => new Map() }));
vi.mock("@/services/meta/ads", () => ({ getCreative: async () => null }));
vi.mock("../landingPage", async (orig) => ({ ...(await orig()), pickCandidates, proactiveCandidate: () => [] }));

const { resolveLandingPageAudits } = await import("../landingPageAudits");

const ad = (ref, linkUrl) => ({ ref, name: ref, linkUrl, funnel_graded: { weak_stage: "add_to_carts" } });
const ok = (url) => ({ audit: { status: "ok", verdict: "fine", findings: [] }, row: { id: url }, reused: false });

describe("resolveLandingPageAudits", () => {
  beforeEach(() => { resolvePageAudit.mockReset(); pickCandidates.mockReset(); });

  it("starts every distinct page's read before any one finishes", async () => {
    pickCandidates.mockReturnValue([ad("ad:0", "https://a.com/p"), ad("ad:1", "https://b.com/p")]);
    const started = [];
    const release = [];
    resolvePageAudit.mockImplementation(({ url }) => new Promise((resolve) => { started.push(url); release.push(() => resolve(ok(url))); }));
    const run = resolveLandingPageAudits(null, {}, { supabase: {}, userId: "u" });
    await vi.waitFor(() => expect(started).toHaveLength(2));
    release.forEach((r) => r());
    const out = await run;
    expect(out.map((p) => p.url)).toEqual(["https://a.com/p", "https://b.com/p"]);
  });

  it("reads a page two ads share once", async () => {
    pickCandidates.mockReturnValue([ad("ad:0", "https://a.com/p?utm_source=fb"), ad("ad:1", "https://a.com/p")]);
    resolvePageAudit.mockImplementation(async ({ url }) => ok(url));
    const out = await resolveLandingPageAudits(null, {}, { supabase: {}, userId: "u" });
    expect(resolvePageAudit).toHaveBeenCalledTimes(1);
    expect(out).toHaveLength(1);
  });

  it("reads fresh when the owner updated their site, and reuses otherwise", async () => {
    pickCandidates.mockReturnValue([ad("ad:0", "https://a.com/p")]);
    resolvePageAudit.mockImplementation(async ({ url }) => ok(url));
    await resolveLandingPageAudits(null, {}, { supabase: {}, userId: "u", refreshPages: true });
    await resolveLandingPageAudits(null, {}, { supabase: {}, userId: "u" });
    expect(resolvePageAudit.mock.calls.map(([p]) => p.reuse)).toEqual([false, true]);
  });
});
