import { describe, it, expect } from "vitest";
import { metaAccountsPayload } from "../metaAccountsPayload";
import { DEFAULT_ACCOUNT_FLAG } from "../defaultAdAccount";

const row = (id, accountId, metadata = {}) => ({
  id, ad_account_id: accountId, connected_at: "2026-09-14T20:00:00Z", metadata,
});

describe("metaAccountsPayload", () => {
  it("puts the default first, so a caller reading accounts[0] lands on it", () => {
    const body = metaAccountsPayload([
      row("r1", "act_next", { ad_account_name: "Next Plate" }),
      row("r2", "act_blot", { ad_account_name: "Blot", [DEFAULT_ACCOUNT_FLAG]: true, pixel_name: "Blot pixel" }),
    ]);
    expect(body.accounts.map((a) => a.id)).toEqual(["act_blot", "act_next"]);
    expect(body.accounts[0]).toMatchObject({ integrationId: "r2", isDefault: true, pixelName: "Blot pixel" });
    expect(body).toMatchObject({ count: 2, defaultAccountId: "act_blot", needsDefault: false });
  });

  it("asks for a default when several accounts arrive with none marked", () => {
    const body = metaAccountsPayload([row("r1", "act_a"), row("r2", "act_b")]);
    expect(body.needsDefault).toBe(true);
    expect(body.defaultAccountId).toBe("act_a");
  });

  it("leaves out a connection with no ad account yet", () => {
    const body = metaAccountsPayload([row("r0", null), row("r1", "act_a")]);
    expect(body.accounts.map((a) => a.id)).toEqual(["act_a"]);
    expect(metaAccountsPayload(null)).toEqual({ accounts: [], count: 0, defaultAccountId: null, needsDefault: false });
  });
});
