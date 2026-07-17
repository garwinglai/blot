import { describe, it, expect } from "vitest";
import { renderAdSetSettings } from "../campaignContext";

describe("renderAdSetSettings — full live ad-set settings for the pinned chat", () => {
  it("renders optimization event, destination, interests, custom audiences, placements", () => {
    const as = {
      optimizationGoalDisplay: "Conversions (Purchase)",
      destinationType: "WEBSITE",
      schedule: null,
      attributionSpec: [{ event_type: "CLICK_THROUGH", window_days: 7 }, { event_type: "VIEW_THROUGH", window_days: 1 }],
      targeting: {
        flexibleSpec: [{ interests: [{ id: "1", name: "Dogs" }, { id: "2", name: "Pet supplies" }] }],
        customAudiences: [{ id: "aud1", name: "Site visitors 30d" }],
        excludedCustomAudiences: [{ id: "aud2" }],
        publisherPlatforms: ["facebook", "instagram"],
        facebookPositions: ["feed"],
        instagramPositions: [],
        locales: [6, 24],
      },
    };
    const lines = renderAdSetSettings(as);
    const text = lines.join("\n");
    expect(text).toContain("Optimizing for: Conversions (Purchase)");
    expect(text).toContain("Destination: Website");
    expect(text).toContain("Detailed interests: Dogs, Pet supplies");
    expect(text).toContain("Custom audiences included: Site visitors 30d");
    expect(text).toContain("Custom audiences excluded: audience aud2"); // falls back to id when no name
    expect(text).toContain("Placements: manual — Facebook (feed); Instagram");
    expect(text).toContain("Languages: restricted to 2 locale(s)");
    expect(text).toContain("Attribution: 7-day click through, 1-day view through");
  });

  it("marks broad + Advantage+ when there are no interests or manual placements", () => {
    const lines = renderAdSetSettings({
      optimizationGoalDisplay: "Link clicks",
      destinationType: "ON_AD",
      targeting: { flexibleSpec: [], customAudiences: [], publisherPlatforms: [] },
    });
    const text = lines.join("\n");
    expect(text).toContain("Destination: Instant Form (in-ad)");
    expect(text).toContain("Detailed interests: none (broad / Advantage+ audience)");
    expect(text).toContain("Placements: Advantage+ (automatic");
  });

  it("tolerates a bare ad set (no targeting) without throwing", () => {
    expect(() => renderAdSetSettings({})).not.toThrow();
    expect(renderAdSetSettings({}).join("\n")).toContain("Detailed interests: none");
  });
});
