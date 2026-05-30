import { describe, it, expect } from "vitest";
import { checkFacebookPageSelected } from "../checkFacebookPageSelected";

describe("checkFacebookPageSelected", () => {
  it("returns hard fail when no integration", () => {
    const r = checkFacebookPageSelected(null);
    expect(r.ok).toBe(false);
    expect(r.severity).toBe("hard");
  });

  it("returns hard fail with no cta when metadata.page_id missing", () => {
    const r = checkFacebookPageSelected({ ad_account_id: "act_1", metadata: {} });
    expect(r.ok).toBe(false);
    expect(r.severity).toBe("hard");
    expect(r.cta).toBeNull();
    expect(r.detail).toMatch(/reconnect meta/i);
  });

  it("returns ok with page name when set", () => {
    const r = checkFacebookPageSelected({
      ad_account_id: "act_1",
      metadata: { page_id: "12345", page_name: "My Brand FB" },
    });
    expect(r.ok).toBe(true);
    expect(r.detail).toMatch(/My Brand FB/);
  });

  it("falls back to page_id when no page_name set", () => {
    const r = checkFacebookPageSelected({
      ad_account_id: "act_1",
      metadata: { page_id: "12345" },
    });
    expect(r.ok).toBe(true);
    expect(r.detail).toMatch(/12345/);
  });
});
