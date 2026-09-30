import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import SetupStatusBar from "../SetupStatusBar";

const render = (entityType, entity) => renderToStaticMarkup(h(SetupStatusBar, { entityType, entity }));

/**
 * ⚠️ THE NOTICE AND THE BUTTON MUST AGREE. It said "Live on Meta" on every pane, which
 * sat beside a Resume button on a paused ad set and contradicted it.
 */
describe("SetupStatusBar", () => {
  it("says live and offers a quiet Pause when the thing is delivering", () => {
    const html = render("campaign", { id: "c1", configuredStatus: "ACTIVE", effectiveStatus: "ACTIVE" });
    expect(html).toContain("Live on Meta.");
    expect(html).toContain("Pause campaign");
  });

  it("says paused and offers Resume when it is switched off", () => {
    const html = render("adset", { id: "s1", configuredStatus: "PAUSED", effectiveStatus: "PAUSED" });
    expect(html).toContain("Paused.");
    expect(html).not.toContain("Live on Meta");
    expect(html).toContain("Resume ad set");
  });

  it("names the parent when a switched-on ad is held by its paused campaign", () => {
    const html = render("ad", { id: "a1", configuredStatus: "ACTIVE", effectiveStatus: "CAMPAIGN_PAUSED" });
    expect(html).toContain("Paused by its campaign.");
    expect(html).not.toContain("Resume ad");
  });
});
