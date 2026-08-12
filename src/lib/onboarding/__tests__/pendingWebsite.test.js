import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  normalizeWebsiteUrl,
  setPendingWebsite,
  clearPendingWebsite,
  takePendingWebsite,
} from "../pendingWebsite";

describe("normalizeWebsiteUrl", () => {
  it("adds https to a bare domain", () => {
    expect(normalizeWebsiteUrl("www.website.com")).toBe("https://www.website.com");
    expect(normalizeWebsiteUrl("  nomohaus.com  ")).toBe("https://nomohaus.com");
  });

  it("keeps an explicit scheme and path", () => {
    expect(normalizeWebsiteUrl("http://shop.co/products")).toBe("http://shop.co/products");
  });

  it("rejects input that isn't a website", () => {
    // Both of these parse as valid URLs once prefixed — the dot is what makes
    // them a site rather than a sentence.
    expect(normalizeWebsiteUrl("asdf")).toBeNull();
    expect(normalizeWebsiteUrl("my store")).toBeNull();
    expect(normalizeWebsiteUrl("")).toBeNull();
    expect(normalizeWebsiteUrl(null)).toBeNull();
  });
});

// The suite runs in node, so there's no document to write cookies to. This is
// the browser's read/write-a-string-per-cookie behaviour, minus the parts these
// functions never touch (domain, expires, secure).
function installCookieJar() {
  const jar = new Map();
  globalThis.document = {
    get cookie() {
      return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
    },
    set cookie(str) {
      const [pair, ...attrs] = str.split(";").map((s) => s.trim());
      const eq = pair.indexOf("=");
      const name = pair.slice(0, eq);
      const expired = attrs.some(
        (a) => /^max-age=/i.test(a) && Number(a.split("=")[1]) <= 0
      );
      if (expired) jar.delete(name);
      else jar.set(name, pair.slice(eq + 1));
    },
  };
}

describe("pending website cookie", () => {
  beforeEach(() => {
    installCookieJar();
    clearPendingWebsite();
  });
  afterEach(() => {
    delete globalThis.document;
  });

  it("carries a URL across the signup round trip", () => {
    setPendingWebsite("https://nomohaus.com");
    expect(takePendingWebsite()).toBe("https://nomohaus.com");
  });

  it("hands the URL over exactly once", () => {
    setPendingWebsite("https://nomohaus.com");
    takePendingWebsite();
    expect(takePendingWebsite()).toBeNull();
  });

  it("returns null when nothing was carried", () => {
    expect(takePendingWebsite()).toBeNull();
  });
});
