import { describe, it, expect } from "vitest";
import { homepageOf } from "../runFreeTool";

describe("homepageOf", () => {
  /**
   * ⚠️ THIS IS WHAT KEEPS THE MATCH CHECK HONEST NOW THAT THE LANDING PAGE TOOL
   * TAKES ONE URL. The page being judged and the page the business context is
   * read from have to be different pages. If they were the same, the audit would
   * be comparing a page against a description written from that same page, and
   * "does the page match what you sell" would always answer yes.
   */
  it("reduces a deep link to the homepage the business is described on", () => {
    expect(homepageOf("https://acme.com/products/serum")).toBe("https://acme.com");
    expect(homepageOf("https://acme.com/collections/all?sort=price")).toBe("https://acme.com");
    expect(homepageOf("https://shop.acme.co.uk/a/b/c#reviews")).toBe("https://shop.acme.co.uk");
  });

  it("leaves a homepage alone", () => {
    expect(homepageOf("https://acme.com")).toBe("https://acme.com");
    expect(homepageOf("https://acme.com/")).toBe("https://acme.com");
  });

  it("keeps a non-default port, which is part of the origin", () => {
    expect(homepageOf("https://acme.com:8443/pricing")).toBe("https://acme.com:8443");
  });

  it("keeps the scheme rather than assuming https", () => {
    expect(homepageOf("http://acme.com/thing")).toBe("http://acme.com");
  });

  it("hands back anything unparseable untouched rather than throwing", () => {
    // Cannot happen in practice — the URL is normalized and SSRF-checked upstream
    // — but a throw here would take down a run that had already been paid for.
    expect(homepageOf("not a url")).toBe("not a url");
    expect(homepageOf("")).toBe("");
  });
});
