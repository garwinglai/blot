import { describe, it, expect } from "vitest";
import { isGuarded } from "../guardedRoutes";

describe("isGuarded", () => {
  it("guards each platform and admin prefix", () => {
    for (const p of ["/home", "/settings", "/brand", "/ads", "/onboarding", "/documentation", "/admin"]) {
      expect(isGuarded(p)).toBe(true);
      expect(isGuarded(`${p}/anything`)).toBe(true);
    }
  });

  // The bug this ordering fixes: middleware waves through any path containing a
  // dot so static assets skip the session lookup. A dot is legal in a dynamic
  // segment, so these must still be recognised as guarded pages.
  it("guards dotted paths inside a dynamic segment", () => {
    expect(isGuarded("/home/abc.def")).toBe(true);
    expect(isGuarded("/admin/x.y")).toBe(true);
    expect(isGuarded("/ads/campaign/123.456")).toBe(true);
  });

  it("does not guard public pages or static assets", () => {
    for (const p of ["/", "/privacy", "/terms", "/blog/post", "/landing", "/textures/grain.svg", "/fonts/x.woff2"]) {
      expect(isGuarded(p)).toBe(false);
    }
  });

  it("matches on a segment boundary, not a bare string prefix", () => {
    expect(isGuarded("/adsomething")).toBe(false);
    expect(isGuarded("/homepage")).toBe(false);
    expect(isGuarded("/administrator")).toBe(false);
  });
});
