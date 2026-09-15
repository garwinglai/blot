import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import IntegrationCard from "../IntegrationCard";
import { pixelHealth } from "../pixelHealth";
import { INTEGRATIONS } from "@/data/integrations";

/**
 * The connected Meta card is one row that opens its settings. Rendered with
 * react-dom/server, since the project has no jsdom. The settings modal renders
 * nothing until opened, so only the card itself is in the markup.
 */
const metaCard = (metadata) =>
  renderToStaticMarkup(
    createElement(IntegrationCard, {
      integration: {
        ...INTEGRATIONS.meta,
        status: "connected",
        userIntegration: { ad_account_id: "act_1", platform_username: "Blot AI", metadata },
      },
      handlers: {},
      connecting: false,
      disconnecting: false,
    }),
  );

describe("the connected Meta card", () => {
  it("shows the default account as one row, with nothing to add when the pixel is fine", () => {
    const html = metaCard({ ad_account_name: "Blot Ads Manager", pixel_id: "px", pixel_status: "active" });
    expect(html).toContain("Blot Ads Manager");
    expect(html).not.toContain("Pixel");
    expect(html).not.toContain("Disconnect");
    expect(html).not.toContain("Retry share");
  });

  it("says so when the pixel needs attention", () => {
    expect(metaCard({ ad_account_name: "Blot Ads Manager" })).toContain("No pixel");
    expect(metaCard({ ad_account_name: "A", pixel_id: "px", pixel_status: "cold_start" })).toContain("Pixel not firing");
  });
});

describe("pixelHealth", () => {
  it("never calls a saved pixel missing just because its status is unknown", () => {
    expect(pixelHealth({ pixel_id: "px" }).warn).toBeNull();
    expect(pixelHealth({}).warn).toBe("No pixel");
    expect(pixelHealth(null).warn).toBe("No pixel");
  });
});
