import { describe, it, expect, vi } from "vitest";
vi.mock("@/services/integrations/meta", () => ({ createMetaClient: () => ({}) }));
const { readParentPaused } = await import("../resumeEntity");

const client = (node) => ({ request: async () => node });

describe("readParentPaused", () => {
  it("names the campaign first, then the ad set, when either still holds the ad off", async () => {
    expect(await readParentPaused(client({ campaign: { effective_status: "PAUSED" }, adset: { effective_status: "PAUSED" } }), "ad", "1")).toBe("campaign");
    expect(await readParentPaused(client({ campaign: { effective_status: "ACTIVE" }, adset: { effective_status: "PAUSED" } }), "ad", "1")).toBe("ad set");
    expect(await readParentPaused(client({ campaign: { effective_status: "ACTIVE" }, adset: { effective_status: "ACTIVE" } }), "ad", "1")).toBeNull();
  });

  it("is null for a campaign, and when Meta cannot be read", async () => {
    expect(await readParentPaused(client({}), "campaign", "1")).toBeNull();
    expect(await readParentPaused({ request: async () => { throw new Error("down"); } }, "ad", "1")).toBeNull();
  });
});
