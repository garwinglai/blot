import { describe, it, expect } from "vitest";
import { checkFacebookPageSelected } from "../checkFacebookPageSelected";

describe("checkFacebookPageSelected", () => {
  it("returns hard fail when no integration", () => {
    const r = checkFacebookPageSelected(null);
    expect(r.ok).toBe(false);
    expect(r.severity).toBe("hard");
  });

  // Cascade: when Meta isn't usable (here, no access token), this gate defers
  // the fix to the meta_account row — it fails but suppresses its own CTA so
  // the "Connect Meta" action isn't duplicated.
  it("defers to meta_account (cta null) when Meta is not usable", () => {
    const r = checkFacebookPageSelected({ ad_account_id: "act_1", access_token: null, metadata: {} });
    expect(r.ok).toBe(false);
    expect(r.severity).toBe("hard");
    expect(r.cta).toBeNull();
    expect(r.detail).toMatch(/connect meta/i);
  });

  it("shows 'Pick a page' cta when Meta is usable but no page is selected", () => {
    const r = checkFacebookPageSelected({
      ad_account_id: "act_1",
      access_token: "tok_live",
      metadata: {},
    });
    expect(r.ok).toBe(false);
    expect(r.severity).toBe("hard");
    expect(r.cta.label).toMatch(/pick a page/i);
  });

  it("returns ok with page name when set", () => {
    const r = checkFacebookPageSelected({
      ad_account_id: "act_1",
      access_token: "tok_live",
      metadata: { page_id: "12345", page_name: "My Brand FB" },
    });
    expect(r.ok).toBe(true);
    expect(r.detail).toMatch(/My Brand FB/);
  });

  it("falls back to page_id when no page_name set", () => {
    const r = checkFacebookPageSelected({
      ad_account_id: "act_1",
      access_token: "tok_live",
      metadata: { page_id: "12345" },
    });
    expect(r.ok).toBe(true);
    expect(r.detail).toMatch(/12345/);
  });

  // A plan that pins its own Page (Campaign › Identity) satisfies the gate even
  // when the account has no default page — push uses the pinned page, so must the gate.
  it("passes on a plan-pinned identity when the account has no default page", () => {
    const r = checkFacebookPageSelected(
      { ad_account_id: "act_1", access_token: "tok_live", metadata: {} },
      { page_id: "999", page_name: "Ellie Pad" },
    );
    expect(r.ok).toBe(true);
    expect(r.detail).toMatch(/Ellie Pad/);
  });

  it("the plan-pinned page wins over the account default in the gate detail", () => {
    const r = checkFacebookPageSelected(
      { ad_account_id: "act_1", access_token: "tok_live", metadata: { page_id: "111", page_name: "Account Page" } },
      { page_id: "999", page_name: "Pinned Page" },
    );
    expect(r.ok).toBe(true);
    expect(r.detail).toMatch(/Pinned Page/);
  });
});
