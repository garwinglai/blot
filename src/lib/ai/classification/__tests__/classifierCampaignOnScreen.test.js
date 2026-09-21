import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * A campaign open beside the chat is not the ask.
 *
 * With a draft on screen, startsBlotBuild reads the message as a NEW campaign only when
 * classifyMode says so. If the hint goes, the classifier answers new_campaign_intent=false
 * for "Create a campaign for @X", no new build is started, and the open draft becomes the
 * campaign Blot works on instead of the one the owner asked for.
 *
 * A SOURCE GUARD, NOT AN EVAL, same as classifierCreativeVsCampaign.test.js. Verified
 * live against the real classifier 2026-09-16: 65 of 66 decisions right over two runs of
 * 11 phrasings x 3, the one miss "Set up a campaign with $50/day", which is honestly
 * ambiguous with a draft open.
 */
const read = (p) => fs.readFileSync(path.join(process.cwd(), p), "utf8");
const CLASSIFIER = read("src/lib/ai/classification/classifyMode.js");
const ROUTE = read("src/app/api/chat/stream/route.js");

describe("the classifier knows a campaign is on screen", () => {
  it("is told, when one is open", () => {
    expect(CLASSIFIER).toContain("metadata.campaign_on_screen");
    expect(CLASSIFIER).toMatch(/existing campaign open on screen/);
  });

  it("judges new_campaign_intent against the campaign on screen, with a create example", () => {
    expect(CLASSIFIER).toMatch(/or that a campaign is open on screen/);
    expect(CLASSIFIER).toContain('"create a campaign for @Product"');
  });

  it("is sent the fact by the chat route, and the card reads the verdict", () => {
    expect(ROUTE).toContain("campaign_on_screen: !!viewedCampaignId");
    expect(ROUTE).toContain("newCampaignIntent: earlyClassification?.new_campaign_intent === true");
  });
});
