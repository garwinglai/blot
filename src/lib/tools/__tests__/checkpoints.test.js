import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { checkpointsFor } from "../checkpoints";
import { TOOLS } from "../freeToolStore";

describe("checkpointsFor", () => {
  it("gives every tool a full list before anything has run", () => {
    for (const tool of TOOLS) {
      const steps = checkpointsFor(tool);
      expect(steps.length, tool).toBeGreaterThanOrEqual(3);
      for (const step of steps) {
        expect(step.step, tool).toBeTruthy();
        expect(step.label, tool).toBeTruthy();
      }
    }
  });

  it("names the middle step after what the tool actually does", () => {
    expect(checkpointsFor("landing_page").map((s) => s.label)).toContain("Reading your page");
    expect(checkpointsFor("ad").map((s) => s.label)).toContain("Looking at your ad");
    expect(checkpointsFor("campaign").map((s) => s.label)).toContain("Working through your numbers");
  });

  /**
   * ⚠️ A STEP THAT WILL NEVER RUN MUST NOT BE LISTED. Showing "Reading your
   * export" to somebody who typed their numbers in leaves one checkpoint unticked
   * at the end of a perfectly successful analysis, which reads as a failure.
   */
  it("only lists the CSV step when there is a CSV", () => {
    const withCsv = checkpointsFor("campaign", { hasCsv: true }).map((s) => s.step);
    const without = checkpointsFor("campaign", { hasCsv: false }).map((s) => s.step);
    expect(withCsv).toContain("parse");
    expect(without).not.toContain("parse");
  });

  it("never lists the CSV step for the other two tools", () => {
    // hasCsv is meaningless there, and a stray true must not conjure a step.
    expect(checkpointsFor("landing_page", { hasCsv: true }).map((s) => s.step)).not.toContain("parse");
    expect(checkpointsFor("ad", { hasCsv: true }).map((s) => s.step)).not.toContain("parse");
  });

  it("falls back to a label rather than an empty row for an unknown tool", () => {
    const steps = checkpointsFor("something-else");
    expect(steps.every((s) => s.label)).toBe(true);
  });

  /**
   * ⚠️ THE IDS HAVE TO MATCH WHAT THE SERVICES EMIT, OR THE CHECKPOINT NEVER
   * TICKS. This is the only thing tying the planned list to the live stream, and
   * a rename on either side is silent: the analysis finishes correctly and the
   * screen still shows it in progress. Asserted against the sources rather than
   * against a copy of the list, so a rename has to break here.
   */
  it("uses step ids the running code actually emits", () => {
    const src = ["src/services/tools/runFreeTool.js", "src/services/tools/diagnoseCampaign.js", "src/app/api/tools/run/route.js"]
      .map((f) => readFileSync(join(process.cwd(), f), "utf8"))
      .join("\n");

    const emitted = new Set([...src.matchAll(/step:\s*"([a-z_]+)"/g)].map((m) => m[1]));
    expect(emitted.size).toBeGreaterThan(2); // guards the scan itself

    for (const tool of TOOLS) {
      for (const { step } of checkpointsFor(tool, { hasCsv: true })) {
        expect(emitted.has(step), `nothing emits step "${step}"`).toBe(true);
      }
    }
  });
});
