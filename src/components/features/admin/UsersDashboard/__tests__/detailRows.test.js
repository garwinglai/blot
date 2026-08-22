import { describe, it, expect } from "vitest";
import { onboardingRows } from "../detailRows";

const onboarding = (websiteUrl) => ({
  websiteUrl,
  businessConfirmed: true,
  completedAt: null,
  shopify: { connected: false, skipped: true, shopDomain: null },
});

const websiteRow = (o) => onboardingRows(o).find((r) => r.label === "Website");

describe("onboardingRows — website", () => {
  it("shows the bare domain but links the real url", () => {
    const row = websiteRow(onboarding("https://www.homitage.com"));
    expect(row.value).toBe("homitage.com");
    expect(row.href).toBe("https://www.homitage.com/");
  });

  it("links a bare domain as https rather than as a path under /admin", () => {
    const row = websiteRow(onboarding("nomohaus.com"));
    expect(row.href).toBe("https://nomohaus.com/");
  });

  it("renders nothing at all for a javascript: url", () => {
    // Both null means DetailGrid drops the row — no dead link, no bare text.
    const row = websiteRow(onboarding("javascript:alert(1)"));
    expect(row.value).toBeNull();
    expect(row.href).toBeNull();
  });

  it("drops the row for a user who never gave a website", () => {
    const row = websiteRow(onboarding(null));
    expect(row.value).toBeNull();
  });
});
