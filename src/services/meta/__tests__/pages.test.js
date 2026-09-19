import { describe, it, expect, vi, beforeEach } from "vitest";

const request = vi.fn();
vi.mock("@/services/integrations/meta", () => ({
  createMetaClient: () => ({ request: (...a) => request(...a) }),
}));

const { resolvePageAccessToken, fetchPageCredentials, fetchPageProfile } = await import("../pages");

beforeEach(() => {
  request.mockReset();
});

/**
 * The rule these cover is "a Page-scoped credential is only ever used for the
 * Page it belongs to". A campaign can pin a Page that isn't the account's, so
 * the stored token has to prove its owner before it's trusted — reusing it blind
 * created Instant Forms on one Page while the ads ran from another.
 */
describe("resolvePageAccessToken", () => {
  it("uses the stored token for the Page it belongs to", async () => {
    const token = await resolvePageAccessToken("USER", "page_1", {
      storedPageToken: "STORED",
      storedPageId: "page_1",
    });
    expect(token).toBe("STORED");
    expect(request).not.toHaveBeenCalled();
  });

  it("derives a token for a DIFFERENT Page instead of reusing the stored one", async () => {
    request.mockResolvedValue({ access_token: "DERIVED" });
    const token = await resolvePageAccessToken("USER", "page_2", {
      storedPageToken: "STORED",
      storedPageId: "page_1",
    });
    expect(token).toBe("DERIVED");
    expect(request).toHaveBeenCalledWith("/page_2", { params: { fields: "access_token" } });
  });

  // Legacy rows were written before the owner was recorded. An unprovable token
  // is treated as no token rather than assumed to match.
  it("derives when the stored token has no recorded owner", async () => {
    request.mockResolvedValue({ access_token: "DERIVED" });
    const token = await resolvePageAccessToken("USER", "page_1", { storedPageToken: "STORED" });
    expect(token).toBe("DERIVED");
  });

  it("compares ids as strings, so a numeric id still matches", async () => {
    const token = await resolvePageAccessToken("USER", "42", {
      storedPageToken: "STORED",
      storedPageId: 42,
    });
    expect(token).toBe("STORED");
  });

  it("returns null when the Page cannot be read, so the caller can say to reconnect", async () => {
    request.mockRejectedValue(new Error("no access"));
    const token = await resolvePageAccessToken("USER", "page_2", {
      storedPageToken: "STORED",
      storedPageId: "page_1",
    });
    expect(token).toBeNull();
  });

  it("takes no options at all", async () => {
    request.mockResolvedValue({ access_token: "DERIVED" });
    expect(await resolvePageAccessToken("USER", "page_1")).toBe("DERIVED");
  });
});

describe("fetchPageCredentials", () => {
  it("returns the Page's name, token and Instagram together", async () => {
    request.mockResolvedValue({
      name: "Nomo Haus",
      access_token: "PAGE_TOKEN",
      instagram_business_account: { id: "ig_1", username: "nomohaus" },
    });
    expect(await fetchPageCredentials("USER", "page_1")).toEqual({
      page_id: "page_1",
      page_name: "Nomo Haus",
      page_access_token: "PAGE_TOKEN",
      instagram_id: "ig_1",
      instagram_username: "nomohaus",
    });
  });

  it("falls back to the older connected_instagram_account link", async () => {
    request.mockResolvedValue({
      name: "Nomo Haus",
      access_token: "PAGE_TOKEN",
      connected_instagram_account: { id: "ig_2", username: null },
    });
    const creds = await fetchPageCredentials("USER", "page_1");
    expect(creds.instagram_id).toBe("ig_2");
    expect(creds.instagram_username).toBeNull();
  });

  // Not an error: the push then makes a page-backed identity and the ads run
  // under this Page's own name on Instagram.
  it("reports no Instagram as null rather than failing", async () => {
    request.mockResolvedValue({ name: "Nomo Haus", access_token: "PAGE_TOKEN" });
    const creds = await fetchPageCredentials("USER", "page_1");
    expect(creds.instagram_id).toBeNull();
    expect(creds.page_access_token).toBe("PAGE_TOKEN");
  });

  // The caller clears what it holds on null. Returning a partial record would
  // let the previous Page's Instagram survive a Page change.
  it("returns null when the Page cannot be read", async () => {
    request.mockRejectedValue(new Error("no access"));
    expect(await fetchPageCredentials("USER", "page_1")).toBeNull();
  });

  it("asks for one Page node carrying both Instagram links", async () => {
    request.mockResolvedValue({ name: "N", access_token: "T" });
    await fetchPageCredentials("USER", "page_1");
    const [path, opts] = request.mock.calls[0];
    expect(path).toBe("/page_1");
    expect(opts.params.fields).toContain("access_token");
    expect(opts.params.fields).toContain("instagram_business_account{");
    expect(opts.params.fields).toContain("connected_instagram_account{");
  });
});

/**
 * How a Page appears ON an ad. The preview used to draw the brand kit's name and
 * logo, which are whatever the owner typed at onboarding, while Meta draws the
 * Page's — so the one surface built to show an owner their ad could show an
 * advertiser that never appears on it.
 */
describe("fetchPageProfile", () => {
  it("returns the name and picture Meta draws in the ad header", async () => {
    request.mockResolvedValue({
      name: "Blot AI",
      picture: { data: { url: "https://cdn/page.jpg" } },
      instagram_business_account: { id: "ig_1", username: "blot.dev", profile_picture_url: "https://cdn/ig.jpg" },
    });
    expect(await fetchPageProfile("USER", "page_1")).toEqual({
      id: "page_1",
      name: "Blot AI",
      picture_url: "https://cdn/page.jpg",
      instagram: { id: "ig_1", username: "blot.dev", picture_url: "https://cdn/ig.jpg" },
    });
  });

  it("reports a Page with no Instagram rather than failing", async () => {
    request.mockResolvedValue({ name: "Blot AI", picture: { data: { url: "https://cdn/p.jpg" } } });
    const profile = await fetchPageProfile("USER", "page_1");
    expect(profile.instagram).toBeNull();
    expect(profile.name).toBe("Blot AI");
  });

  // ⚠️ This answers a CLIENT route. fetchPageCredentials is the one that carries
  // the Page access token, and it is for the server alone.
  it("never returns an access token", async () => {
    request.mockResolvedValue({ name: "Blot AI", access_token: "SECRET" });
    const profile = await fetchPageProfile("USER", "page_1");
    expect(JSON.stringify(profile)).not.toContain("SECRET");
    expect(profile).not.toHaveProperty("page_access_token");
    expect(request.mock.calls[0][1].params.fields).not.toContain("access_token");
  });

  it("returns null when the Page cannot be read, so the preview keeps its fallback", async () => {
    request.mockRejectedValue(new Error("no access"));
    expect(await fetchPageProfile("USER", "page_1")).toBeNull();
  });
});
