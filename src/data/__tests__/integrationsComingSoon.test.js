/** A "coming soon" integration must not evict the people already using it. */

import { describe, it, expect } from "vitest";
import { INTEGRATIONS, groupIntegrations } from "../integrations";

const connectedShopify = [{ platform: "shopify", metadata: {} }];

describe("shopify is coming soon", () => {
  it("is flagged, so a new account cannot start a connection", () => {
    expect(INTEGRATIONS.shopify.comingSoon).toBe(true);
  });

  it("lands in the coming-soon group for an account with no connection", () => {
    const { comingSoon, available, connected } = groupIntegrations([]);
    expect(comingSoon.map((i) => i.id)).toContain("shopify");
    expect(available.map((i) => i.id)).not.toContain("shopify");
    expect(connected.map((i) => i.id)).not.toContain("shopify");
  });

  it("keeps its routes and its keys flow intact", () => {
    // Coming soon is a UI grouping, not a teardown. Everything behind it still resolves.
    expect(INTEGRATIONS.shopify.connectUrl).toBeTruthy();
    expect(INTEGRATIONS.shopify.disconnectUrl).toBeTruthy();
  });
});

describe("an account already connected keeps its card", () => {
  it("shows shopify as connected, not as coming soon", () => {
    const { connected, comingSoon } = groupIntegrations(connectedShopify);
    expect(connected.map((i) => i.id)).toContain("shopify");
    expect(comingSoon.map((i) => i.id)).not.toContain("shopify");
  });

  it("carries the user's own integration record through, so disconnect can work", () => {
    const { connected } = groupIntegrations(connectedShopify);
    expect(connected.find((i) => i.id === "shopify").userIntegration).toBeTruthy();
  });

  it("still hides a coming-soon integration nobody has connected", () => {
    // The rule is about live connections, not about exempting every flagged tile.
    const { comingSoon } = groupIntegrations(connectedShopify);
    expect(comingSoon.map((i) => i.id)).toContain("google");
  });

  it("leaves hidden integrations out of every group", () => {
    const groups = groupIntegrations(connectedShopify);
    const all = [...groups.connected, ...groups.available, ...groups.comingSoon];
    expect(all.map((i) => i.id)).not.toContain("instagram");
  });
});
