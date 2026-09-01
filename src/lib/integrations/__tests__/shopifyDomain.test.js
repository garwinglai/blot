import { describe, it, expect } from "vitest";
import { readShopDomain } from "../shopifyDomain";

describe("readShopDomain", () => {
  /**
   * ⚠️ THE REGRESSION. A store URL pasted from a browser bar was refused for
   * carrying a protocol or a www, which reads as the form being broken to
   * somebody looking at their own working store.
   */
  it.each([
    "blot-shop-2.myshopify.com",
    "https://blot-shop-2.myshopify.com",
    "http://blot-shop-2.myshopify.com/",
    "https://www.blot-shop-2.myshopify.com",
    "BLOT-SHOP-2.MyShopify.com",
    "  blot-shop-2.myshopify.com  ",
    "https://blot-shop-2.myshopify.com/admin/products?page=2",
    "blot-shop-2.myshopify.com.",
  ])("connects %s straight away", (input) => {
    expect(readShopDomain(input)).toEqual({ domain: "blot-shop-2.myshopify.com" });
  });

  it("completes a bare store handle", () => {
    expect(readShopDomain("blot-shop-2")).toEqual({ domain: "blot-shop-2.myshopify.com" });
  });

  /**
   * ⚠️ A CUSTOM DOMAIN IS A LOOKUP, NOT AN ERROR. Refusing it is what produced two
   * stacked complaints in one modal: an old one about the site that failed, and a
   * new one about the perfectly good address typed to replace it.
   */
  it.each([
    ["https://www.nomohaus.com", "nomohaus.com"],
    ["allbirds.com", "allbirds.com"],
    ["https://shop.example.co.uk/collections/all", "shop.example.co.uk"],
  ])("sends %s to be looked up", (input, expected) => {
    expect(readShopDomain(input)).toEqual({ website: expected });
  });

  it("refuses input that is not an address at all", () => {
    expect(readShopDomain("not a domain").error).toBeTruthy();
    expect(readShopDomain("-store").error).toBeTruthy();
    expect(readShopDomain("https://").error).toBeTruthy();
  });

  it("asks for something rather than complaining about nothing", () => {
    expect(readShopDomain("").error).toBe("Enter your website address.");
    expect(readShopDomain("   ").error).toBe("Enter your website address.");
    expect(readShopDomain(null).error).toBe("Enter your website address.");
  });
});
