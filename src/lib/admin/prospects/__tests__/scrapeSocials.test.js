import { describe, it, expect } from "vitest";
import { isThirdPartyHost } from "../scrapeSocials";

describe("isThirdPartyHost", () => {
  it("catches the marketplace listing that produced ig:thumbtack", () => {
    // "Unparalleled Roofing, LLC" advertised to its Thumbtack profile; reading
    // that page returned Thumbtack's own Instagram.
    expect(isThirdPartyHost("https://www.thumbtack.com/ca/la/roofing/unparalleled/")).toBe(true);
  });

  it("catches directories, link-in-bio pages and booking hosts", () => {
    for (const u of [
      "https://www.yelp.com/biz/some-med-spa",
      "https://linktr.ee/somebrand",
      "https://booksy.com/en-us/123_studio",
      "https://www.facebook.com/somepage",
      "https://calendly.com/acme/intro",
    ]) expect(isThirdPartyHost(u)).toBe(true);
  });

  it("treats a merchant's own Shopify store as theirs", () => {
    // myshopify.com IS the business's storefront, not a third party's page.
    expect(isThirdPartyHost("https://coolbrand.myshopify.com/products/x")).toBe(false);
  });

  it("passes ordinary business websites through", () => {
    for (const u of [
      "https://evolvemedspa.com/", "https://www.readyroofer.com/roof-replacement",
      "https://shop.qureskincare.com/",
    ]) expect(isThirdPartyHost(u)).toBe(false);
  });

  it("matches subdomains but not lookalike domains", () => {
    expect(isThirdPartyHost("https://pro.thumbtack.com/x")).toBe(true);
    // A business legitimately called "notyelp.com" must not be blocked.
    expect(isThirdPartyHost("https://notyelp.com/")).toBe(false);
  });

  it("does not throw on a malformed url", () => {
    expect(isThirdPartyHost("not a url")).toBe(false);
    expect(isThirdPartyHost("")).toBe(false);
  });
});
