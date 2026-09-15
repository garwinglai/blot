/** The Meta card shows the owner's default account, never an arbitrary one of their rows. */

import { describe, it, expect } from "vitest";
import { groupIntegrations } from "../integrations";

const row = (id, metadata = {}) => ({ platform: "meta", ad_account_id: id, metadata });
const metaCard = (rows) => groupIntegrations(rows).connected.find((i) => i.id === "meta");

describe("the Meta card with several ad accounts", () => {
  it("shows the default account and its pixel, not the first row", () => {
    const card = metaCard([
      row("act_next", { pixel_id: "px_next" }),
      row("act_blot", { pixel_id: "px_blot", is_default_ad_account: true }),
    ]);
    expect(card.status).toBe("connected");
    expect(card.userIntegration.ad_account_id).toBe("act_blot");
    expect(card.userIntegration.metadata.pixel_id).toBe("px_blot");
  });

  // Letting the oldest account win silently is how one business got planned on another's pixel.
  it("asks for a default when none is marked", () => {
    expect(metaCard([row("act_1"), row("act_2")]).status).toBe("select_account");
  });

  it("does not ask when there is only one account", () => {
    expect(metaCard([row("act_1")]).status).toBe("connected");
  });

  it("still surfaces a connection that needs reconnecting", () => {
    const card = metaCard([row("act_1", { needs_reconnection: true }), row("act_2")]);
    expect(card.status).toBe("needs_reconnection");
  });
});
