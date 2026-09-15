import { describe, it, expect } from "vitest";
import {
  filterGrantedAdAccounts, priorChoicesByAccount, defaultAccountIdAfterConnect,
  connectPixelFields, accountChoiceFields,
} from "../connectRows";

const px = (id, name = id) => ({ id, name, last_fired_time: null });

describe("filterGrantedAdAccounts", () => {
  it("never empties a list Meta returned", () => {
    const raw = [{ id: "act_1", tasks: [] }];
    expect(filterGrantedAdAccounts(raw, null)).toEqual(raw);
  });

  it("keeps only accounts in the businesses the owner granted", () => {
    const raw = [{ id: "act_1", business: { id: "b1" } }, { id: "act_2", business: { id: "b2" } }];
    const debug = { data: { granular_scopes: [{ scope: "business_management", target_ids: ["b2"] }] } };
    expect(filterGrantedAdAccounts(raw, debug).map((a) => a.id)).toEqual(["act_2"]);
  });
});

describe("the default after a connect", () => {
  const two = [{ id: "act_1" }, { id: "act_2" }];

  it("keeps the owner's earlier default when it is still granted", () => {
    const prior = priorChoicesByAccount([
      { ad_account_id: "act_2", metadata: { is_default_ad_account: true } },
    ]);
    expect(defaultAccountIdAfterConnect(two, prior)).toBe("act_2");
  });

  it("makes the only account the default, since there is nothing to choose", () => {
    expect(defaultAccountIdAfterConnect([{ id: "act_1" }], new Map())).toBe("act_1");
  });

  // ⚠️ Several accounts and no earlier pick is the owner's decision. The modal asks.
  it("picks nothing when several accounts are new", () => {
    expect(defaultAccountIdAfterConnect(two, new Map())).toBeNull();
  });

  it("drops an earlier default the owner no longer granted", () => {
    const prior = priorChoicesByAccount([
      { ad_account_id: "act_gone", metadata: { is_default_ad_account: true } },
    ]);
    expect(defaultAccountIdAfterConnect(two, prior)).toBeNull();
  });
});

describe("the pixel a connect saves", () => {
  // ⚠️ This used to save the first pixel on every account: a silent guess.
  it("saves nothing when the account has several pixels and no earlier pick", () => {
    expect(connectPixelFields(null, [px("a"), px("b")])).toEqual({});
  });

  it("saves the only pixel, since there is nothing to choose", () => {
    expect(connectPixelFields(null, [px("a", "Site")])).toMatchObject({ pixel_id: "a", pixel_name: "Site" });
  });

  it("keeps the owner's earlier pick when that pixel is still on the account", () => {
    const prior = { pixel_id: "b", pixel_name: "Main" };
    expect(connectPixelFields(prior, [px("a"), px("b")])).toBe(prior);
  });

  it("drops an earlier pick that is no longer on the account", () => {
    expect(connectPixelFields({ pixel_id: "gone" }, [px("a"), px("b")])).toEqual({});
  });

  it("keeps the earlier pick when the pixel listing failed", () => {
    const prior = { pixel_id: "b" };
    expect(connectPixelFields(prior, null)).toBe(prior);
    expect(connectPixelFields(null, null)).toEqual({});
  });
});

describe("accountChoiceFields", () => {
  it("flags only the default account", () => {
    const base = { defaultAccountId: "act_1", prior: null, pixels: [] };
    expect(accountChoiceFields({ ...base, accountId: "act_1" }).is_default_ad_account).toBe(true);
    expect(accountChoiceFields({ ...base, accountId: "act_2" })).not.toHaveProperty("is_default_ad_account");
  });
});
