import { describe, it, expect } from "vitest";
import { normalizeUrl, displayHost } from "../websiteUrl";

describe("normalizeUrl", () => {
  it("keeps a fully qualified url", () => {
    expect(normalizeUrl("https://www.homitage.com")).toBe("https://www.homitage.com/");
  });

  it("adds https to a bare domain so it can't resolve relative to /admin", () => {
    expect(normalizeUrl("homitage.com")).toBe("https://homitage.com/");
  });

  it("refuses a javascript: url instead of linking it", () => {
    // Onboarding's step 1 is a free-text field and this ends up in an href on a
    // page opened with an admin session.
    expect(normalizeUrl("javascript:alert(document.cookie)")).toBeNull();
    expect(normalizeUrl("JavaScript:alert(1)")).toBeNull();
  });

  it("refuses data: and file: urls", () => {
    expect(normalizeUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(normalizeUrl("file:///etc/passwd")).toBeNull();
  });

  it("returns null for empty, blank and non-string input", () => {
    expect(normalizeUrl(null)).toBeNull();
    expect(normalizeUrl("")).toBeNull();
    expect(normalizeUrl("   ")).toBeNull();
    expect(normalizeUrl(42)).toBeNull();
  });

  it("allows plain http, which plenty of small sites still are", () => {
    expect(normalizeUrl("http://shop.example.com")).toBe("http://shop.example.com/");
  });
});

describe("displayHost", () => {
  it("strips scheme and www", () => {
    expect(displayHost("https://www.homitage.com")).toBe("homitage.com");
  });

  it("keeps a subdomain, which is the whole identity of some sites", () => {
    expect(displayHost("https://streamone.carrd.co")).toBe("streamone.carrd.co");
  });

  it("keeps a meaningful path but drops a bare trailing slash", () => {
    expect(displayHost("https://example.com/store/")).toBe("example.com/store");
    expect(displayHost("https://example.com/")).toBe("example.com");
  });

  it("shows nothing for a url it would refuse to link", () => {
    expect(displayHost("javascript:alert(1)")).toBeNull();
  });
});
