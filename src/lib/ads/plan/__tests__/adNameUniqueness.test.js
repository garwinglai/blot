import { describe, it, expect } from "vitest";
import { buildAdNames, buildAdName } from "../naming";
import { DEFAULT_URL_PARAMS, buildUrlTags, resolveUrlParams, assertMacrosIntact } from "../trackingParams";

const ad = (ad_index, strategy, extra = {}) => ({
  ad_index,
  angle: { angle_strategy: strategy },
  media_type: "image",
  ...extra,
});
const opts = { date: new Date("2026-09-17T12:00:00Z"), timeZone: "UTC" };

/**
 * Two ads on one angle launch on the same day in the same format, so the whole
 * name matches. Meta accepts duplicate ad names, which is why nothing caught it.
 */
describe("ad names are unique across a plan", () => {
  it("numbers the ads that would otherwise share a name", () => {
    const names = buildAdNames([ad(0, "pain"), ad(1, "pain")], opts);
    expect(names.get(0)).toBe("Pain | Image | 09-17-2026 | 1");
    expect(names.get(1)).toBe("Pain | Image | 09-17-2026 | 2");
  });

  // Most angles hold one ad. A trailing "| 1" on every ad in the account would
  // be noise on the common case, so a name that stands alone is left alone.
  it("leaves a name that appears once exactly as it was", () => {
    const names = buildAdNames([ad(0, "pain"), ad(1, "social_proof")], opts);
    expect(names.get(0)).toBe("Pain | Image | 09-17-2026");
    expect(names.get(1)).toBe("Social proof | Image | 09-17-2026");
  });

  it("never renumbers a name the owner typed", () => {
    const names = buildAdNames([ad(0, "pain", { name_override: "Hero shot" }), ad(1, "pain")], opts);
    expect(names.get(0)).toBe("Hero shot");
    expect(names.get(1)).toBe("Pain | Image | 09-17-2026");
  });

  it("produces no duplicates on a realistic 6-ad, 3-angle plan", () => {
    const creatives = [
      ad(0, "pain"), ad(1, "pain"),
      ad(2, "social_proof"), ad(3, "social_proof"),
      ad(4, "urgency"), ad(5, "urgency"),
    ];
    const names = [...buildAdNames(creatives, opts).values()];
    expect(new Set(names).size).toBe(6);
    // The single-ad builder cannot do this on its own — that is why it exists.
    const naive = creatives.map((c) => buildAdName(c, opts));
    expect(new Set(naive).size).toBe(3);
  });

  it("orders the numbering by ad_index, whatever order it is handed", () => {
    const names = buildAdNames([ad(3, "pain"), ad(1, "pain")], opts);
    expect(names.get(1)).toBe("Pain | Image | 09-17-2026 | 1");
    expect(names.get(3)).toBe("Pain | Image | 09-17-2026 | 2");
  });
});

/**
 * ⚠️ Meta substitutes {{ad.id}} only if the braces arrive RAW. Percent-encoding
 * them is accepted by the API and silently never substituted.
 */
describe("utm_content carries Meta's ad id macro", () => {
  it("resolves {ad} to the macro rather than an angle", () => {
    const rows = resolveUrlParams(DEFAULT_URL_PARAMS, { campaignName: "Sales | Leo Bed [by Blot]" });
    expect(rows.find((r) => r.key === "utm_content").value).toBe("{{ad.id}}");
  });

  it("sends the braces unencoded while still encoding everything else", () => {
    const tags = buildUrlTags(DEFAULT_URL_PARAMS, { campaignName: "Sales | Leo Bed" });
    expect(tags).toContain("utm_content={{ad.id}}");
    expect(tags).not.toContain("%7B");
    expect(tags).toContain("utm_campaign=Sales%20%7C%20Leo%20Bed");
  });

  it("refuses a string whose macro braces got encoded on the way out", () => {
    expect(() => assertMacrosIntact("utm_content=%7B%7Bad.id%7D%7D")).toThrow(/percent-encoded/i);
  });
});

/**
 * ⚠️ {{placement}} and {{site_source_name}} are UNVERIFIED for the API and ship
 * as an experiment. These pin the mechanics so the experiment measures Meta's
 * behaviour rather than ours: the macros must leave here raw and intact, or a
 * blank utm_term would look like Meta's fault when it was our encoder's.
 */
describe("the placement experiment", () => {
  it("carries both macros unencoded in the default template", () => {
    const tags = buildUrlTags(DEFAULT_URL_PARAMS, { campaignName: "S" });
    expect(tags).toContain("utm_term={{placement}}");
    expect(tags).toContain("site_source_name={{site_source_name}}");
    expect(tags).not.toContain("%7B");
  });

  // They are ordinary rows, so an owner who reads a blank utm_term in analytics
  // can drop them from any ad without waiting on a deploy.
  it("still builds a valid string once the owner removes them", () => {
    const trimmed = DEFAULT_URL_PARAMS.filter((r) => r.key !== "utm_term" && r.key !== "site_source_name");
    expect(buildUrlTags(trimmed, { campaignName: "S" }))
      .toBe("utm_source=meta&utm_medium=paid&utm_campaign=S&utm_content={{ad.id}}");
  });
});
