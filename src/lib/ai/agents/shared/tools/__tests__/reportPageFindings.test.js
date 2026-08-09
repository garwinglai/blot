/**
 * The point of this tool is that the marks on the owner's page come from the SAME model turn that
 * wrote the prose above them. So what matters is that it normalizes what the model hands back
 * without inventing anything, and that it never leaks a page the owner can open without a pass.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

process.env.PAGE_PASS_SECRET = "test-signing-secret";

const { createReportPageFindingsTool } = await import("../reportPageFindings");
const { verifyPagePass } = await import("@/services/analysis/onDemand/pagePass");

const run = (input, ctx = { userId: "u1" }) => createReportPageFindingsTool(ctx).execute(input);

beforeEach(() => vi.clearAllMocks());

describe("what it hands the card", () => {
  it("signs a pass for the owner so they can open the page they were just told about", async () => {
    const { page_findings } = await run({ url: "https://shop.com/serum", verdict: "Strong offer, buried price", findings: [] });
    expect(verifyPagePass(page_findings.pass, "u1")).toBe("https://shop.com/serum");
  });

  it("keeps the issue, the fix and the section it was seen in", async () => {
    const { page_findings } = await run({
      url: "https://shop.com/serum",
      verdict: "The price is three screens down",
      findings: [{ issue: "Price sits below the brand story", fix: "Move the price above the fold", severity: "warn", section: 3 }],
    });
    expect(page_findings.findings[0]).toEqual({
      issue: "Price sits below the brand story",
      fix: "Move the price above the fold",
      severity: "warn",
      viewport: "mobile",
      section: 3,
    });
  });

  it("carries an empty findings list, because a clean page is still worth showing", async () => {
    const { page_findings } = await run({ url: "https://shop.com", verdict: "Nothing to fix", findings: [] });
    expect(page_findings.findings).toEqual([]);
    expect(page_findings.pass).toBeTruthy();
  });
});

describe("what it refuses to take on trust", () => {
  it("collapses any severity that isn't 'critical' down to a warning", async () => {
    const { page_findings } = await run({
      url: "https://shop.com",
      verdict: "v",
      findings: [
        { issue: "a", fix: "a", severity: "critical" },
        { issue: "b", fix: "b", severity: "catastrophic" },
        { issue: "c", fix: "c", severity: "" },
      ],
    });
    expect(page_findings.findings.map((f) => f.severity)).toEqual(["critical", "warn", "warn"]);
  });

  // A section number the model made up would ring the wrong slice of the owner's page, which is
  // worse than not ringing one at all.
  it("drops a section number that isn't a real section", async () => {
    const { page_findings } = await run({
      url: "https://shop.com",
      verdict: "v",
      findings: [
        { issue: "a", fix: "a", severity: "warn", section: 0 },
        { issue: "b", fix: "b", severity: "warn", section: -2 },
        { issue: "c", fix: "c", severity: "warn" },
      ],
    });
    expect(page_findings.findings.map((f) => f.section)).toEqual([null, null, null]);
  });

  it("caps a runaway list rather than filling the page with labels", async () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ issue: `i${i}`, fix: `f${i}`, severity: "warn", section: 1 }));
    const { page_findings } = await run({ url: "https://shop.com", verdict: "v", findings: many });
    expect(page_findings.findings.length).toBeLessThanOrEqual(6);
  });

  it("returns no pass when there is no owner to sign for, so the card offers no viewer", async () => {
    const { page_findings } = await run({ url: "https://shop.com", verdict: "v", findings: [] }, {});
    expect(page_findings.pass).toBeNull();
    expect(page_findings.url).toBe("https://shop.com");
  });
});
