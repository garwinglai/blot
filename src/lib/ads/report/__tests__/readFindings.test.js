import { describe, it, expect } from "vitest";
import { readFindings } from "../readFindings";

const BODY = `## Tracking · problem
**5 leads on 3 clicks: the lead event is likely firing on a page view.** Your pixel works, so this is not a broken pixel. Check where the event fires before relaunch.

## Ads · note
**The 7 days free ad took 72% of spend and all 5 leads.** Too little to grade.
\`\`\`creative
ad:1
\`\`\``;

describe("readFindings", () => {
  it("splits the body into findings with topic, severity, point and why", () => {
    const { findings, lead } = readFindings(BODY);
    expect(lead).toBe("");
    expect(findings).toHaveLength(2);
    expect(findings[0]).toEqual({
      topic: "Tracking",
      severity: "problem",
      point: "5 leads on 3 clicks: the lead event is likely firing on a page view.",
      detail: "Your pixel works, so this is not a broken pixel. Check where the event fires before relaunch.",
      adRefs: [],
    });
  });

  it("lifts an ad's picture out of the paragraph by ref", () => {
    const ads = readFindings(BODY).findings[1];
    expect(ads.adRefs).toEqual(["ad:1"]);
    expect(ads.detail).toBe("Too little to grade.");
  });

  it("lifts the glance lines out of the lead, bolded or not, and only above the findings", () => {
    const read = readFindings(`Next: Keep it running and wait 3 days.\n**Spend:** $4.94 a lead, under your $8 goal.\nFunnel: Clicks are normal.\n\n${BODY}\nNext: not a glance line`);
    expect(read.glance).toEqual({ next: "Keep it running and wait 3 days.", spend: "$4.94 a lead, under your $8 goal.", funnel: "Clicks are normal." });
    expect(read.lead).toBe("");
    expect(read.findings[1].detail).toContain("Next: not a glance line");
  });

  it("reads the glance lines mid-stream, before the first finding arrives", () => {
    expect(readFindings("Next: Wait.\nSpend: Too early.")).toEqual({ lead: "", glance: { next: "Wait.", spend: "Too early." }, findings: [] });
  });

  it("keeps the rows while the next finding's heading is still being written", () => {
    for (const partial of ["## Ads", "## Cost ·", "##"]) {
      const read = readFindings(`${BODY}\n\n${partial}`);
      expect(read?.findings).toHaveLength(2);
    }
    // A finished essay heading anywhere but the last line is still an essay.
    expect(readFindings(`${BODY}\n\n## Since your last changes\nNothing changed.`)).toBeNull();
  });

  it("returns null for an old essay, so it still renders as written", () => {
    expect(readFindings("## Can you trust this\nTwo things sit between you and the numbers.")).toBeNull();
    expect(readFindings("Just a paragraph.")).toBeNull();
    expect(readFindings("")).toBeNull();
  });

  it("returns null when a read mixes findings with other headings", () => {
    expect(readFindings(`${BODY}\n\n## Since your last changes\nNothing changed.`)).toBeNull();
  });

  it("tolerates small format slips without losing the row", () => {
    const { findings } = readFindings("## cost - Watch\nCPM is $125, about 4x normal. On 197 views it is noise.");
    expect(findings[0]).toMatchObject({ topic: "Cost", severity: "watch", point: "CPM is $125, about 4x normal.", detail: "On 197 views it is noise." });
    expect(readFindings("## Funnel · urgent\n**x**").findings[0].severity).toBe("note");
  });

  it("draws a finding as soon as its heading streams in", () => {
    const partial = "## Tracking · problem\n**5 leads on 3 cl";
    expect(readFindings(partial).findings[0]).toMatchObject({ topic: "Tracking", point: "5 leads on 3 cl" });
  });
});
