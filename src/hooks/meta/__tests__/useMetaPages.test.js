import { describe, it, expect } from "vitest";
import { metaPagesKey } from "../useMetaPages";

/**
 * The key IS the isolation. Facebook Pages are listed per ad account
 * (/act_X/promote_pages), so an account missing from the key means two
 * campaigns on two accounts share one cached list and the second sees the
 * first's Pages — and picks an identity its own account cannot post as.
 */
describe("metaPagesKey", () => {
  it("separates two ad accounts", () => {
    expect(metaPagesKey({ adAccountId: "act_1" })).not.toBe(metaPagesKey({ adAccountId: "act_2" }));
  });

  it("separates two Pages on the same account", () => {
    const a = metaPagesKey({ adAccountId: "act_1", pageId: "page_1" });
    const b = metaPagesKey({ adAccountId: "act_1", pageId: "page_2" });
    expect(a).not.toBe(b);
  });

  it("carries both as query params", () => {
    expect(metaPagesKey({ adAccountId: "act_1", pageId: "page_1" }))
      .toBe("/api/meta/pages?adAccountId=act_1&pageId=page_1");
  });

  // A campaign built before the pin existed has no account; the route then
  // answers for the owner's default, which is what it always did.
  it("asks for the default account when none is named", () => {
    expect(metaPagesKey()).toBe("/api/meta/pages");
    expect(metaPagesKey({})).toBe("/api/meta/pages");
    expect(metaPagesKey({ adAccountId: null, pageId: null })).toBe("/api/meta/pages");
  });

  it("still keys on the Page alone when the account is unknown", () => {
    expect(metaPagesKey({ pageId: "page_1" })).toBe("/api/meta/pages?pageId=page_1");
  });

  it("is stable for the same inputs, so SWR dedupes rather than refetching", () => {
    const args = { adAccountId: "act_1", pageId: "page_1" };
    expect(metaPagesKey(args)).toBe(metaPagesKey({ ...args }));
  });
});
