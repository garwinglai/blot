import { describe, it, expect } from "vitest";
import { filterAccessibleAdAccounts } from "../oauth";

describe("filterAccessibleAdAccounts", () => {
  it("returns empty array for non-array input", () => {
    expect(filterAccessibleAdAccounts(null)).toEqual([]);
    expect(filterAccessibleAdAccounts(undefined)).toEqual([]);
    expect(filterAccessibleAdAccounts({})).toEqual([]);
  });

  it("returns empty array for empty input", () => {
    expect(filterAccessibleAdAccounts([])).toEqual([]);
  });

  it("keeps accounts with ADVERTISE task", () => {
    const input = [{ id: "act_1", name: "A", tasks: ["ADVERTISE"] }];
    expect(filterAccessibleAdAccounts(input)).toEqual(input);
  });

  it("keeps accounts with MANAGE task", () => {
    const input = [{ id: "act_2", name: "B", tasks: ["MANAGE"] }];
    expect(filterAccessibleAdAccounts(input)).toEqual(input);
  });

  it("keeps accounts with multiple tasks including a usable one", () => {
    const input = [{ id: "act_3", name: "C", tasks: ["ANALYZE", "ADVERTISE"] }];
    expect(filterAccessibleAdAccounts(input)).toEqual(input);
  });

  it("drops accounts with only ANALYZE (read-only access — can't push campaigns)", () => {
    const input = [{ id: "act_4", name: "D", tasks: ["ANALYZE"] }];
    expect(filterAccessibleAdAccounts(input)).toEqual([]);
  });

  it("drops accounts with empty tasks array (no granted permissions)", () => {
    const input = [{ id: "act_5", name: "E", tasks: [] }];
    expect(filterAccessibleAdAccounts(input)).toEqual([]);
  });

  it("KEEPS accounts with missing tasks field (lenient — no signal from Meta)", () => {
    // Personal ad accounts, non-Business-Manager accounts, and certain API
    // response variations omit `tasks`. We keep them rather than hide
    // every account and strand the user.
    const input = [{ id: "act_6", name: "F" }];
    expect(filterAccessibleAdAccounts(input)).toEqual(input);
  });

  it("mixed list — only explicitly-restricted accounts are dropped", () => {
    const input = [
      { id: "act_granted", name: "Blot Ads", tasks: ["ADVERTISE", "MANAGE", "ANALYZE"] }, // kept
      { id: "act_readonly", name: "Gar Lai", tasks: ["ANALYZE"] },                        // dropped (explicit, no ADV/MGR)
      { id: "act_none", name: "NextPlate", tasks: [] },                                    // dropped (explicit empty)
      { id: "act_legacy", name: "Better Belongings" },                                     // kept (no tasks field)
    ];
    const out = filterAccessibleAdAccounts(input);
    expect(out.map((a) => a.id).sort()).toEqual(["act_granted", "act_legacy"]);
  });
});
