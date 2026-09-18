import { describe, it, expect } from "vitest";
import {
  DEFAULT_URL_PARAMS,
  getPlanUrlParams,
  resolveUrlParams,
  applyUrlParams,
  buildUrlTags,
} from "../trackingParams";
import { buildTrackingParamsUpdate } from "../planEditTransforms";

describe("getPlanUrlParams", () => {
  it("falls back to the default when unset or empty", () => {
    expect(getPlanUrlParams(null)).toBe(DEFAULT_URL_PARAMS);
    expect(getPlanUrlParams({ tracking: { url_params: [] } })).toBe(DEFAULT_URL_PARAMS);
  });
  it("returns the plan's own template when set", () => {
    const rows = [{ key: "utm_source", value: "fb" }];
    expect(getPlanUrlParams({ tracking: { url_params: rows } })).toBe(rows);
  });
});

describe("resolveUrlParams", () => {
  // ⚠️ {ad} is Meta's macro now, not the angle. The angle could not identify an
  // ad (several share one) and could not tell the same creative apart when it
  // ran in a prospecting and a retention ad set.
  it("resolves {campaign} to the name and {ad} to Meta's ad id macro", () => {
    const out = resolveUrlParams(DEFAULT_URL_PARAMS, { campaignName: "Spring Sale" });
    expect(out).toEqual([
      { key: "utm_source", value: "meta" },
      { key: "utm_medium", value: "paid" },
      { key: "utm_campaign", value: "Spring Sale" },
      { key: "utm_content", value: "{{ad.id}}" },
      { key: "utm_term", value: "{{placement}}" },
      { key: "site_source_name", value: "{{site_source_name}}" },
    ]);
  });
  it("still drops rows whose value resolves to empty", () => {
    const out = resolveUrlParams(
      [{ key: "utm_campaign", value: "{campaign}" }, { key: "utm_source", value: "meta" }],
      { campaignName: "" },
    );
    expect(out).toEqual([{ key: "utm_source", value: "meta" }]);
  });
  it("drops keyless rows and dedupes by key (first wins)", () => {
    const out = resolveUrlParams(
      [{ key: "", value: "x" }, { key: "utm_source", value: "a" }, { key: "utm_source", value: "b" }],
      {},
    );
    expect(out).toEqual([{ key: "utm_source", value: "a" }]);
  });
});

describe("buildUrlTags", () => {
  it("builds a bare query string with no leading ?", () => {
    const tags = buildUrlTags(DEFAULT_URL_PARAMS, { campaignName: "Spring" });
    expect(tags).toBe(
      "utm_source=meta&utm_medium=paid&utm_campaign=Spring"
      + "&utm_content={{ad.id}}&utm_term={{placement}}&site_source_name={{site_source_name}}",
    );
    expect(tags.startsWith("?")).toBe(false);
  });
  // Meta stores url_tags verbatim (probed on v23.0), so an unencoded campaign
  // name would ship its spaces and pipes straight into the destination URL.
  it("percent-encodes values", () => {
    const tags = buildUrlTags([{ key: "utm_campaign", value: "{campaign}" }], {
      campaignName: "Blot | Leads | 2026-08",
    });
    expect(tags).toBe("utm_campaign=Blot%20%7C%20Leads%20%7C%202026-08");
  });
  // A DCO ad is still ONE Meta Ad object, so its id is a real, useful value —
  // unlike the angle, which had none to give.
  it("keeps utm_content on the DCO path", () => {
    expect(buildUrlTags(DEFAULT_URL_PARAMS, { campaignName: "S" })).toContain("utm_content={{ad.id}}");
  });
  it("returns null when nothing resolves, so the field is omitted", () => {
    expect(buildUrlTags([{ key: "utm_campaign", value: "{campaign}" }], { campaignName: "" })).toBe(null);
  });
});

describe("applyUrlParams", () => {
  it("appends params, preserving existing query and overwriting collisions", () => {
    const url = applyUrlParams("https://nomohaus.com/?ref=x", [
      { key: "utm_source", value: "meta" },
      { key: "ref", value: "y" },
    ]);
    const u = new URL(url);
    expect(u.searchParams.get("utm_source")).toBe("meta");
    expect(u.searchParams.get("ref")).toBe("y");
  });
  it("returns the input unchanged for a non-URL", () => {
    expect(applyUrlParams("not a url", [{ key: "a", value: "b" }])).toBe("not a url");
  });
});

describe("buildTrackingParamsUpdate", () => {
  it("cleans keys, dedupes, and stores under tracking.url_params", () => {
    const next = buildTrackingParamsUpdate({}, [
      { key: " utm_source ", value: " meta " },
      { key: "", value: "junk" },
      { key: "utm_source", value: "dup" },
    ]);
    expect(next.tracking.url_params).toEqual([{ key: "utm_source", value: "meta" }]);
  });
  it("empty result round-trips back to the default via getPlanUrlParams", () => {
    const next = buildTrackingParamsUpdate({}, []);
    expect(next.tracking.url_params).toEqual([]);
    expect(getPlanUrlParams({ tracking: next.tracking })).toBe(DEFAULT_URL_PARAMS);
  });
});
