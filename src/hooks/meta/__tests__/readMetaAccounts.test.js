import { describe, it, expect, vi, afterEach } from "vitest";
import { readMetaAccounts } from "../useMetaAccounts";

afterEach(() => vi.unstubAllGlobals());

describe("readMetaAccounts", () => {
  // The defaults flow decides the account dialog on this, so it must be the
  // server's list, never a cache SWR emptied under it.
  it("returns the fetched list", async () => {
    const body = { accounts: [{ id: "act_1" }, { id: "act_2" }], count: 2 };
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => body })));
    expect(await readMetaAccounts()).toEqual(body);
  });

  it("returns null when the read fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, json: async () => ({}) })));
    expect(await readMetaAccounts()).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    expect(await readMetaAccounts()).toBeNull();
  });
});
