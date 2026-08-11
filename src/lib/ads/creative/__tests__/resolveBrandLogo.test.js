/**
 * The advertiser's logo, resolved for the image model (issue #8).
 *
 * A replicated ad shipped wearing the reference brand's logo because nothing ever
 * sent the model the user's mark. These pin the two things that make the fix safe:
 * it resolves a FRESH url (Fal fetches server-side, and stored signed urls expire),
 * and it returns null rather than a stand-in when there is no logo.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const resolveAssetUrls = vi.fn();
vi.mock("@/services/assets/resolveAssetUrls", () => ({
  resolveAssetUrls: (...a) => resolveAssetUrls(...a),
}));

const { resolveBrandLogoUrl } = await import("../resolveBrandLogo");

/** Minimal Supabase query-builder double: .from().select().eq().or().order().limit() */
function fakeSupabase(rows, { throwOn = null } = {}) {
  const calls = { or: null, order: null, limit: null, eq: null };
  const builder = {
    select: () => builder,
    eq: (col, val) => { calls.eq = [col, val]; return builder; },
    or: (expr) => { calls.or = expr; return builder; },
    order: (col, opts) => { calls.order = [col, opts]; return builder; },
    limit: async (n) => {
      calls.limit = n;
      if (throwOn === "query") throw new Error("connection reset");
      return { data: rows, error: null };
    },
  };
  return { from: () => builder, __calls: calls };
}

beforeEach(() => {
  vi.clearAllMocks();
  resolveAssetUrls.mockResolvedValue({ "logo-1": "https://cdn/fresh-signed-logo.png" });
});

describe("resolveBrandLogoUrl", () => {
  it("resolves the logo asset to a fresh url", async () => {
    const url = await resolveBrandLogoUrl(fakeSupabase([{ id: "logo-1" }]), "u1");
    expect(url).toBe("https://cdn/fresh-signed-logo.png");
    // Fresh, not the stored source_url: Fal fetches this server-side and a stored
    // signed storage url can already be expired.
    expect(resolveAssetUrls).toHaveBeenCalledWith(expect.anything(), "u1", ["logo-1"]);
  });

  it("matches either is_logo or the logo category", async () => {
    const sb = fakeSupabase([{ id: "logo-1" }]);
    await resolveBrandLogoUrl(sb, "u1");
    expect(sb.__calls.or).toBe("is_logo.eq.true,asset_category.eq.logo");
  });

  it("takes the NEWEST logo — a re-upload is a rebrand", async () => {
    const sb = fakeSupabase([{ id: "logo-1" }]);
    await resolveBrandLogoUrl(sb, "u1");
    expect(sb.__calls.order).toEqual(["created_at", { ascending: false }]);
    expect(sb.__calls.limit).toBe(1);
  });

  it("scopes to the user", async () => {
    const sb = fakeSupabase([{ id: "logo-1" }]);
    await resolveBrandLogoUrl(sb, "u1");
    expect(sb.__calls.eq).toEqual(["user_id", "u1"]);
  });

  it("returns null when the advertiser has no logo on file", async () => {
    expect(await resolveBrandLogoUrl(fakeSupabase([]), "u1")).toBeNull();
    expect(resolveAssetUrls).not.toHaveBeenCalled();
  });

  it("returns null when the row exists but the url can't be resolved", async () => {
    resolveAssetUrls.mockResolvedValue({});
    expect(await resolveBrandLogoUrl(fakeSupabase([{ id: "logo-1" }]), "u1")).toBeNull();
  });

  it("degrades to null on a query failure instead of blocking a generation", async () => {
    // Branding must never be the reason an owner's build dies.
    const sb = fakeSupabase([], { throwOn: "query" });
    expect(await resolveBrandLogoUrl(sb, "u1")).toBeNull();
  });

  it("returns null without a client or a user", async () => {
    expect(await resolveBrandLogoUrl(null, "u1")).toBeNull();
    expect(await resolveBrandLogoUrl(fakeSupabase([{ id: "logo-1" }]), null)).toBeNull();
  });

  it("never reads brandKit.logo_url, which can be a homepage SCREENSHOT", async () => {
    // Two of the three brand-kit builders define logo_url as
    //   findLogoUrl(assets) || branding.homepage_screenshot_url
    // and handing a screenshot to the image model captioned "this is the
    // advertiser's mark" is worse than the bug it replaces. This resolver takes a
    // supabase client and a userId — there is no brand kit in its signature at all,
    // so the screenshot cannot reach it.
    expect(resolveBrandLogoUrl.length).toBe(2);
    const src = (await import("fs")).readFileSync(
      new URL("../resolveBrandLogo.js", import.meta.url), "utf8",
    );
    // Comments stripped: the header DOCUMENTS why brandKit is avoided, so asserting
    // on raw source would fail on its own explanation.
    const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(code).not.toMatch(/brandKit/);
    expect(code).not.toMatch(/homepage_screenshot_url/);
    expect(code).not.toMatch(/source_url/);
  });
});
