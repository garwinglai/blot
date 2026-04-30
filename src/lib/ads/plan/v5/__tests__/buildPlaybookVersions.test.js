import { describe, it, expect } from "vitest";
import { buildPlaybookVersions } from "../buildPlaybookVersions";
import { PINNED_PLAYBOOK_VERSIONS } from "../playbookVersions.constants";

describe("buildPlaybookVersions", () => {
  it("returns all 6 master-doc keys", () => {
    const out = buildPlaybookVersions();
    expect(Object.keys(out).sort()).toEqual([
      "benchmarks_data",
      "diagnosticTree",
      "fatigue",
      "funnelTaxonomy",
      "killScale",
      "profitability",
    ]);
  });

  it("mirrors PINNED_PLAYBOOK_VERSIONS values", () => {
    const out = buildPlaybookVersions();
    expect(out.funnelTaxonomy).toBe(PINNED_PLAYBOOK_VERSIONS.funnelTaxonomy);
    expect(out.profitability).toBe(PINNED_PLAYBOOK_VERSIONS.profitability);
    expect(out.benchmarks_data).toBe(PINNED_PLAYBOOK_VERSIONS.benchmarks_data);
  });

  it("returns a fresh mutable object (not the frozen constant)", () => {
    const a = buildPlaybookVersions();
    const b = buildPlaybookVersions();
    expect(a).not.toBe(b);
    expect(() => { a.funnelTaxonomy = "v2"; }).not.toThrow();
  });
});
