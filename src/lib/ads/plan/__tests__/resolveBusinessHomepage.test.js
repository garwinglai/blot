/**
 * Where the ads land when the plan has no product page of its own.
 *
 * ⚠️ A hand-written fixture would not catch a resolver reading the wrong key
 * names — a fixture written from the same wrong assumption agrees with itself.
 * So the producer tests below drive the REAL builders (buildBrandKit,
 * buildBusinessProfile, push's raw row) and assert the resolver reads what
 * they actually emit.
 */
import { describe, it, expect, vi } from "vitest";
import { resolveBusinessHomepage } from "../planAccessors";

const HOMEPAGE = "https://nomohaus.com";

describe("the shapes callers actually hold", () => {
  // push queries business_profiles directly, so it holds the raw column.
  it("reads the raw business_profiles row", () => {
    expect(resolveBusinessHomepage({ industry: "pet", source_url: HOMEPAGE })).toBe(HOMEPAGE);
  });

  it("reads the brand kit, whose key is website_url and never url", () => {
    expect(resolveBusinessHomepage(null, { business_name: "NomoHaus", website_url: HOMEPAGE })).toBe(HOMEPAGE);
  });

  it("prefers the profile when both are present", () => {
    expect(resolveBusinessHomepage({ source_url: HOMEPAGE }, { website_url: "https://old.example" })).toBe(HOMEPAGE);
  });

  it("answers null rather than undefined when a business genuinely has no site", () => {
    expect(resolveBusinessHomepage(null, null)).toBeNull();
    expect(resolveBusinessHomepage({}, {})).toBeNull();
  });

  // Every one of these is a key that does not exist on any real object — reading
  // them returns undefined silently, with no error anywhere.
  it("is not fooled by the key names the old inline expression guessed at", () => {
    expect(resolveBusinessHomepage({ url: HOMEPAGE })).toBeNull();
    expect(resolveBusinessHomepage(null, { url: HOMEPAGE })).toBeNull();
  });
});

/**
 * The half a fixture cannot test: that the resolver and the BUILDERS agree on a key name. These
 * drive the real functions, so renaming a field in either producer fails here instead of silently
 * turning the landing-page read back off.
 */
describe("the producers and the resolver agree on a key name", () => {
  it("buildBrandKit's output carries the homepage where the resolver looks for it", async () => {
    const bp = {
      id: "bp-1",
      user_id: "u1",
      business_name: "NomoHaus",
      business_description: "Design-led pet goods",
      industry: "pet",
      target_audience: "dog owners",
      source_url: HOMEPAGE,
      has_product_images: true,
      industry_benchmarks: null,
      benchmarks_fetched_at: null,
    };
    // Enough of a client for the "no branding record yet" path, which returns the minimal kit.
    const supabase = {
      from(table) {
        const rows = table === "business_profiles" ? bp : null;
        const chain = {
          select: () => chain,
          eq: () => chain,
          order: () => chain,
          limit: () => chain,
          maybeSingle: () => Promise.resolve({ data: rows, error: null }),
          single: () => Promise.resolve({ data: null, error: { code: "PGRST116" } }),
          then: (res) => res({ data: [], error: null }),
        };
        return chain;
      },
    };
    const { buildBrandKit } = await import("@/lib/brand/buildBrandKit");
    const kit = await buildBrandKit(supabase, "u1");

    expect(kit).toBeTruthy();
    expect(resolveBusinessHomepage(null, kit)).toBe(HOMEPAGE);
  });

  /**
   * ⚠️ buildBusinessProfile carries no URL field at all. Pinned so that anyone
   * who later adds one here knows the resolver has to learn its name too.
   */
  it("buildBusinessProfile carries no homepage, so the brand kit is the only chat-path source", async () => {
    const supabase = {
      from() {
        const chain = {
          select: () => chain,
          eq: () => chain,
          not: () => chain,
          order: () => chain,
          maybeSingle: () => Promise.resolve({ data: null, error: null }),
          then: (resolve) => resolve({ data: [], error: null }),
        };
        return chain;
      },
    };
    const { buildBusinessProfile } = await import("@/lib/ads/business/BusinessProfile");
    const profile = await buildBusinessProfile(supabase, "u1", {
      brandKit: { industry: "pet", website_url: HOMEPAGE, assets: [] },
    });

    expect(resolveBusinessHomepage(profile)).toBeNull();
    expect(Object.keys(profile)).not.toContain("source_url");
  });
});

// The whole point of one resolver: the page Blot reads before launch and the
// page the ads actually get have to be the same page.
describe("plan time and push time cannot disagree", () => {
  it("gives both callers the same answer from their different shapes", () => {
    const rawRow = { industry: "pet", source_url: HOMEPAGE };          // what push holds
    const kit = { business_name: "NomoHaus", website_url: HOMEPAGE };  // what plan time holds
    expect(resolveBusinessHomepage(rawRow)).toBe(resolveBusinessHomepage(null, kit));
  });
});
