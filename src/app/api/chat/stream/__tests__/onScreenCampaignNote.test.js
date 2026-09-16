import { describe, it, expect } from "vitest";
import { onScreenCampaignNote } from "../onScreenCampaignNote";

describe("a campaign open in the panel while the chat builds a new one", () => {
  const brief = "\n\n[CAMPAIGN CONTEXT: Old Draft]\nAd set 1 | Broad | US";

  it("hands Blot the campaign, so it can answer about what the chip says it sees", () => {
    const note = onScreenCampaignNote("Old Draft", brief);
    expect(note).toContain('"Old Draft"');
    expect(note).toContain("[CAMPAIGN CONTEXT: Old Draft]");
  });

  it("says first that it is not the campaign being built", () => {
    const note = onScreenCampaignNote("Old Draft", brief);
    expect(note.indexOf("not the campaign this chat is building")).toBeLessThan(note.indexOf("[CAMPAIGN CONTEXT"));
  });

  it("still reads with no name and no brief", () => {
    const note = onScreenCampaignNote(null);
    expect(note).toContain("another campaign");
    expect(note).not.toContain("undefined");
  });
});
