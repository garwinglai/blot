import { describe, it, expect } from "vitest";
import {
  defaultAdAccountRow, accountRowFor, needsDefaultAccount, DEFAULT_ACCOUNT_FLAG,
} from "../defaultAdAccount";

// Mirrors garwing@blot.dev on 2026-09-14: two businesses, saved in the same
// microsecond, each with its own pixel. The oldest row is NOT the default.
const nextPlate = { id: "r1", ad_account_id: "act_next", metadata: { pixel_id: "px_next" } };
const blot = {
  id: "r2", ad_account_id: "act_blot", metadata: { pixel_id: "px_blot", [DEFAULT_ACCOUNT_FLAG]: true },
};
const rows = [nextPlate, blot];

describe("defaultAdAccountRow", () => {
  it("uses the account the owner marked, not the first row", () => {
    expect(defaultAdAccountRow(rows).ad_account_id).toBe("act_blot");
  });

  it("falls back to the oldest account when nothing is marked", () => {
    const unmarked = [nextPlate, { ...blot, metadata: { pixel_id: "px_blot" } }];
    expect(defaultAdAccountRow(unmarked).ad_account_id).toBe("act_next");
  });

  it("skips rows that have no ad account", () => {
    const pending = { id: "r0", ad_account_id: null, metadata: {} };
    expect(defaultAdAccountRow([pending, nextPlate]).ad_account_id).toBe("act_next");
    expect(defaultAdAccountRow([pending])).toBeNull();
    expect(defaultAdAccountRow(null)).toBeNull();
  });
});

describe("accountRowFor", () => {
  it("uses the account named for this work over the default", () => {
    expect(accountRowFor(rows, "act_next").ad_account_id).toBe("act_next");
  });

  it("uses the default when nothing is named", () => {
    expect(accountRowFor(rows).ad_account_id).toBe("act_blot");
  });

  it("falls back to the default when the named account is gone", () => {
    expect(accountRowFor(rows, "act_disconnected").ad_account_id).toBe("act_blot");
  });

  // The default pixel is whatever is saved on the resolved account, so the pixel
  // can never come from a different business than the account.
  it("carries that account's own pixel", () => {
    expect(accountRowFor(rows).metadata.pixel_id).toBe("px_blot");
    expect(accountRowFor(rows, "act_next").metadata.pixel_id).toBe("px_next");
  });
});

describe("needsDefaultAccount", () => {
  it("asks only when several accounts exist and none is marked", () => {
    expect(needsDefaultAccount(rows)).toBe(false);
    expect(needsDefaultAccount([nextPlate])).toBe(false);
    expect(needsDefaultAccount([nextPlate, { ...blot, metadata: {} }])).toBe(true);
  });
});
