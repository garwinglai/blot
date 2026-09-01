import { describe, it, expect } from "vitest";
import { readShopDomain } from "../shopifyDomain";

describe("readShopDomain", () => {
  /**
   * ⚠️ THE REGRESSION. A real store URL came back as "Enter a valid myshopify.com
   * URL" because the input demanded a bare domain, so anything pasted from a
   * browser bar was refused. None of these differences change which store is
   * being named.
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
  ])("accepts %s", (input) => {
    expect(readShopDomain(input)).toEqual({ domain: "blot-shop-2.myshopify.com" });
  });

  /** Shopify's own admin calls the store by its handle, so that is what people type. */
  it("completes a bare store handle", () => {
    expect(readShopDomain("blot-shop-2")).toEqual({ domain: "blot-shop-2.myshopify.com" });
  });

  /**
   * ⚠️ A CUSTOM DOMAIN IS REFUSED, AND THE MESSAGE HAS TO EARN THAT. Shopify only
   * serves the OAuth endpoint on the myshopify address, so accepting this would
   * fail later inside a popup instead of here where we can explain it.
   */
  it("names the custom domain and says where the real one lives", () => {
    const { domain, error } = readShopDomain("https://www.nomohaus.com");
    expect(domain).toBeUndefined();
    expect(error).toContain("nomohaus.com");
    expect(error).toContain(".myshopify.com");
    expect(error).toContain("Settings");
  });

  it("refuses a lookalike domain", () => {
    expect(readShopDomain("myshopify.com.evil.test").error).toBeTruthy();
    expect(readShopDomain("-store.myshopify.com").error).toBeTruthy();
    expect(readShopDomain("store.myshopify.com.au").error).toBeTruthy();
  });

  it("asks for something rather than complaining about nothing", () => {
    expect(readShopDomain("").error).toBe("Enter your store address.");
    expect(readShopDomain("   ").error).toBe("Enter your store address.");
    expect(readShopDomain(null).error).toBe("Enter your store address.");
    expect(readShopDomain(undefined).error).toBe("Enter your store address.");
  });
});
