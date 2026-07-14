import { describe, it, expect } from "vitest";
import { normalizePrivacyUrl } from "../normalizePrivacyUrl";

describe("normalizePrivacyUrl", () => {
  it("adds https:// to a bare domain + path", () => {
    expect(normalizePrivacyUrl("nomohaus.com/privacy")).toEqual({
      url: "https://nomohaus.com/privacy",
      error: null,
    });
  });

  it("keeps an already-complete https URL and lowercases the host", () => {
    expect(normalizePrivacyUrl("https://WWW.Site.com/Privacy").url).toBe(
      "https://www.site.com/Privacy"
    );
  });

  it("upgrades http to https", () => {
    expect(normalizePrivacyUrl("http://site.com/privacy").url).toBe("https://site.com/privacy");
  });

  it("strips a stray leading @ and whitespace", () => {
    expect(normalizePrivacyUrl("  @site.com/privacy ").url).toBe("https://site.com/privacy");
  });

  it("rejects a blank value with a clear ask", () => {
    const r = normalizePrivacyUrl("");
    expect(r.url).toBeNull();
    expect(r.error).toMatch(/privacy policy/i);
  });

  it("rejects a non-domain like 'privacy'", () => {
    expect(normalizePrivacyUrl("privacy").url).toBeNull();
  });

  it("rejects a bare homepage (no privacy page path)", () => {
    const r = normalizePrivacyUrl("site.com");
    expect(r.url).toBeNull();
    expect(r.error).toMatch(/homepage|privacy/i);
  });

  it("rejects non-web schemes instead of rewriting them", () => {
    expect(normalizePrivacyUrl("mailto:me@site.com").url).toBeNull();
  });
});
