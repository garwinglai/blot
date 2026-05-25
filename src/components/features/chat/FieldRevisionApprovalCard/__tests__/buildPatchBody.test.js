import { describe, it, expect } from "vitest";
import { buildPatchBody } from "../buildPatchBody";

describe("buildPatchBody", () => {
  it("routes cta + hook directly", () => {
    expect(buildPatchBody("cta", "SHOP_NOW")).toEqual({ row_key: "cta", value: "SHOP_NOW" });
    expect(buildPatchBody("hook", "Six clicks to your next favorite tee")).toEqual({
      row_key: "hook", value: "Six clicks to your next favorite tee",
    });
  });

  it("wraps headline into copy.headlines[0]", () => {
    const out = buildPatchBody("headline", "Soft, fitted, lasting");
    expect(out.row_key).toBe("copy");
    expect(out.value.headlines).toEqual([{ text: "Soft, fitted, lasting", length: 21 }]);
  });

  it("wraps primary_text into copy.primary_texts[0]", () => {
    const out = buildPatchBody("primary_text", "Body copy.");
    expect(out.row_key).toBe("copy");
    expect(out.value.primary_texts[0].text).toBe("Body copy.");
  });

  it("wraps description into copy.descriptions[0]", () => {
    const out = buildPatchBody("description", "Soft tee");
    expect(out.row_key).toBe("copy");
    expect(out.value.descriptions[0].text).toBe("Soft tee");
  });

  it("falls through for unknown fields", () => {
    expect(buildPatchBody("angle", { label: "Benefit" })).toEqual({
      row_key: "angle", value: { label: "Benefit" },
    });
  });
});
