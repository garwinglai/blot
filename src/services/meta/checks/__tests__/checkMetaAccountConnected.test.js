import { describe, it, expect } from "vitest";
import { checkMetaAccountConnected } from "../checkMetaAccountConnected";

describe("checkMetaAccountConnected", () => {
  it("returns hard fail when no integration", () => {
    const r = checkMetaAccountConnected(null);
    expect(r.ok).toBe(false);
    expect(r.severity).toBe("hard");
    expect(r.cta.href).toBe("/settings?tab=integrations");
    expect(r.id).toBe("meta_account");
  });

  it("returns hard fail when needs_reconnection flag set", () => {
    const r = checkMetaAccountConnected({
      ad_account_id: "act_1",
      metadata: { needs_reconnection: true },
    });
    expect(r.ok).toBe(false);
    expect(r.cta.label).toMatch(/reconnect/i);
  });

  it("returns hard fail when ad_account_id missing", () => {
    const r = checkMetaAccountConnected({ ad_account_id: null, metadata: {} });
    expect(r.ok).toBe(false);
    expect(r.cta.label).toMatch(/select ad account/i);
  });

  it("returns hard fail when access token missing", () => {
    const r = checkMetaAccountConnected({
      ad_account_id: "act_1",
      access_token: null,
      metadata: {},
    });
    expect(r.ok).toBe(false);
    expect(r.cta.label).toMatch(/reconnect/i);
  });

  it("returns ok when integration is connected + account selected", () => {
    const r = checkMetaAccountConnected({
      ad_account_id: "act_123",
      access_token: "tok_live",
      metadata: {},
    });
    expect(r.ok).toBe(true);
    expect(r.cta).toBeNull();
    expect(r.detail).toMatch(/act_123/);
  });

  it("includes the ad account name in the detail when known", () => {
    const r = checkMetaAccountConnected({
      ad_account_id: "act_123",
      access_token: "tok_live",
      metadata: { ad_account_name: "Blot Ads Manager" },
    });
    expect(r.detail).toBe("Connected to Blot Ads Manager (act_123)");
  });
});
