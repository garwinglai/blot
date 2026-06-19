import { describe, it, expect } from "vitest";
import { resolveInstagramIdentity } from "../instagramIdentity";

describe("resolveInstagramIdentity", () => {
  it("prefers the Meta connection's captured IG account", () => {
    const r = resolveInstagramIdentity({
      metaMetadata: { instagram_id: "111", page_id: "page_a" },
      instagramIntegration: { metadata: { instagram_account_id: "222", page_id: "page_a" } },
      pageId: "page_a",
    });
    expect(r).toEqual({ identityId: "111", source: "meta_integration", status: "ok" });
  });

  it("uses the research IG integration when linked to the same ads Page", () => {
    const r = resolveInstagramIdentity({
      metaMetadata: { page_id: "page_a" },
      instagramIntegration: { metadata: { instagram_account_id: "222", page_id: "page_a" } },
      pageId: "page_a",
    });
    expect(r).toEqual({ identityId: "222", source: "instagram_integration", status: "ok" });
  });

  it("scans all_accounts for a Page match, not just the primary", () => {
    const r = resolveInstagramIdentity({
      metaMetadata: {},
      instagramIntegration: {
        metadata: {
          instagram_account_id: "primary", // linked to page_x
          page_id: "page_x",
          all_accounts: [
            { instagram_account_id: "primary", page_id: "page_x" },
            { instagram_account_id: "match", page_id: "page_a" },
          ],
        },
      },
      pageId: "page_a",
    });
    expect(r.identityId).toBe("match");
    expect(r.status).toBe("ok");
  });

  it("flags ig_wrong_page when the research IG is linked to a different Page", () => {
    const r = resolveInstagramIdentity({
      metaMetadata: { page_id: "page_a" },
      instagramIntegration: { metadata: { instagram_account_id: "222", page_id: "page_b" } },
      pageId: "page_a",
    });
    expect(r).toEqual({ identityId: null, source: null, status: "ig_wrong_page" });
  });

  it("returns no_ig when nothing is connected", () => {
    expect(resolveInstagramIdentity({ metaMetadata: {}, instagramIntegration: null, pageId: "page_a" }))
      .toEqual({ identityId: null, source: null, status: "no_ig" });
  });

  it("returns no_ig on empty input", () => {
    expect(resolveInstagramIdentity()).toEqual({ identityId: null, source: null, status: "no_ig" });
  });
});
