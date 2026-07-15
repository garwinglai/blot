import { describe, it, expect } from "vitest";
import { buildIdentityUpdate } from "../planEditTransforms";

describe("buildIdentityUpdate — pins the campaign Page identity", () => {
  it("stores the picked page id + name", () => {
    const next = buildIdentityUpdate({}, { pageId: "111", pageName: "Ellie Pad" });
    expect(next.identity).toEqual({ page_id: "111", page_name: "Ellie Pad" });
  });

  it("coerces a numeric id to string, tolerates a missing name", () => {
    const next = buildIdentityUpdate({}, { pageId: 222 });
    expect(next.identity).toEqual({ page_id: "222", page_name: null });
  });

  it("a null pageId clears the pin (push falls back to the account Page)", () => {
    const next = buildIdentityUpdate({ identity: { page_id: "111", page_name: "X" } }, { pageId: null });
    expect(next.identity).toBeNull();
  });
});
