import { describe, it, expect } from "vitest";
import { renderStateBlock } from "../stateBlock";

const today = "TODAY: Saturday, November 1, 2026";

// Step 7, 2026-11-01: what is on screen and in progress, as facts beside the owner's message.
describe("[RIGHT NOW]", () => {
  it("says the date, the open panel and that nothing is in progress", () => {
    const out = renderStateBlock({ today, panel: "brandkit" });
    expect(out).toMatch(/Today: Saturday, November 1, 2026/);
    expect(out).toMatch(/On screen: their brand kit is open/);
    expect(out).toMatch(/In progress in this chat: nothing yet/);
  });

  it("keeps a setup in progress while a campaign is open beside it, for reference", () => {
    const out = renderStateBlock({ today, panel: "campaigns", campaignInView: "reference", building: true, product: "Blot" });
    expect(out).toMatch(/open beside the chat for reference/);
    expect(out).toMatch(/a campaign is being set up/);
    expect(out).toMatch(/Product in focus: Blot/);
  });

  it("names the ad open in the editor and a hand-filled draft", () => {
    const out = renderStateBlock({ today, panel: "plan", draft: { manual: true }, adOpen: 2 });
    expect(out).toMatch(/Ad 3 of the draft is open in the editor/);
    expect(out).toMatch(/filling in by hand/);
  });

  it("states facts, never commands", () => {
    expect(renderStateBlock({ today, panel: "campaigns", campaignInView: "launched", pinned: true })).not.toMatch(/\b(do not|never|must|always)\b/i);
  });
});
