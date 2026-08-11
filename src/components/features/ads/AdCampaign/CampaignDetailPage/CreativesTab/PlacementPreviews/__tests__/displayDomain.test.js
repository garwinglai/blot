import { describe, it, expect } from "vitest";
import { displayDomain } from "../displayDomain";

/**
 * ⚠️ NO FALLBACK. The previews used to draw the BRAND's domain with a literal
 * "yourbrand.com" fallback, so a NomoHaus ad whose Destination read nomohaus.com
 * previewed as YOURBRAND.COM — the one surface that exists to show where an ad
 * goes could not catch a wrong or missing link. An empty destination must come
 * back empty so the caller can render it as something to fix.
 */
describe("displayDomain", () => {
  it("returns the bare host for a full url", () => {
    expect(displayDomain("https://nomohaus.com/products/leo-bed")).toBe("nomohaus.com");
  });

  it("drops www so the row reads the way Meta shows it", () => {
    expect(displayDomain("https://www.nomohaus.com")).toBe("nomohaus.com");
  });

  it("accepts a bare domain, which is what people paste", () => {
    expect(displayDomain("nomohaus.com")).toBe("nomohaus.com");
    expect(displayDomain("www.nomohaus.com/leo-bed")).toBe("nomohaus.com");
  });

  it("ignores query strings and lowercases the host", () => {
    expect(displayDomain("HTTPS://NomoHaus.com?utm_source=ig")).toBe("nomohaus.com");
  });

  it("keeps a subdomain, which is a real different destination", () => {
    expect(displayDomain("https://shop.nomohaus.com/leo")).toBe("shop.nomohaus.com");
  });

  it("returns EMPTY for no destination — never a placeholder domain", () => {
    for (const empty of [null, undefined, "", "   "]) {
      expect(displayDomain(empty)).toBe("");
    }
  });

  it("never invents yourbrand.com", () => {
    expect(displayDomain(null)).not.toMatch(/yourbrand/i);
    expect(displayDomain("https://nomohaus.com")).not.toMatch(/yourbrand/i);
  });

  // Unparseable text still means the owner typed SOMETHING, and claiming "no
  // destination" there would be a lie. Show what they typed.
  it("hands back unparseable text rather than claiming there is no destination", () => {
    expect(displayDomain("not a url at all")).toBe("not a url at all");
  });
});
