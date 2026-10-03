import { describe, it, expect } from "vitest";
import { addedWordsOnCanvas, ADDED_WORDS_MAX } from "../inventedOnCanvas";
import { checkV2Concepts } from "@/lib/ads/campaignFlow/strategy/checkAdCopy";

// Dogfood 2026-10-02, the two ads as they were drawn.
const ownerPicture = 'for the second one, i want to show a chat bubble on the left side and a title that say "AI that runs your meta ads", then on the right side show an ai created ad, you can choose any product.\nBlot\'s pick: The AI-created ad shows a stainless steel insulated water bottle.';
const ownerShown = ["Blot", "AI ads", "AI that runs", "your meta", "ads", "Message it like you would message a media buyer. You approve or deny.", "Built by Blot", "AI created ad", "Draft, awaiting approval", "Stays cold, all", "day", "Approve or deny, you decide.", "Approve", "You", "Launch a campaign for the steel water bottle.", "Blot AI", "Done. Creative, audience and budget are ready. Approve or deny."].join("\n");

describe("words the layout adds", () => {
  it("counts the layout's own words past a handful, and names the longest lines", () => {
    const [fault] = addedWordsOnCanvas(ownerShown, `AI that runs your meta ads ${ownerPicture} Blot`);
    expect(fault).toMatch(/^\d+ words on the ad are the layout's own/);
    expect(Number(fault.split(" ")[0])).toBeGreaterThan(ADDED_WORDS_MAX);
    expect(fault).toContain("Message it like you would message");
  });

  it("leaves an ad that sets the idea's words, and counts nothing without the idea", () => {
    expect(addedWordsOnCanvas("Blot\nYou tell it.\nIt builds the campaign.\nApprove\nDeny", "You tell it. It builds the campaign. A chat with Approve and Deny. Blot")).toEqual([]);
    expect(addedWordsOnCanvas(ownerShown, null)).toEqual([]);
  });
});

describe("one line, said once", () => {
  const concept = (hook, picture) => ({ id: "1", hook, design: { picture, render: "designed", photo: null }, draft: { headline: "Message it like your media buyer.", primary_text: "Ask it to build a campaign and you approve or deny.", description: "You keep control of spend.", cta: "SIGN_UP" } });
  const research = { sections: {} };
  const said = 'A clean chat window. Founder types: "Build me a campaign for my new skincare line, $40 a day." Blot replies with a tidy card.';

  it("sends back words on the image that the drawn screen already says", () => {
    expect(checkV2Concepts([concept('"Build me a campaign."', said)], research).join(" ")).toMatch(/already says it/);
  });

  it("keeps words on the image that say something the screen does not", () => {
    expect(checkV2Concepts([concept("You text it. It builds it.", said)], research).join(" ")).not.toMatch(/already says it/);
  });
});

describe("a count the ad was never given", () => {
  it("is named", async () => {
    const { inventedOnCanvas } = await import("../inventedOnCanvas");
    expect(inventedOnCanvas("Blot reviewed your 3 live campaigns while you slept", ["Your ad fixes, ready before coffee"])[0]).toMatch(/3 live campaigns/);
  });
  it("stands when the ad's own words give it, and clocks, dates and labels pass", async () => {
    const { inventedOnCanvas } = await import("../inventedOnCanvas");
    expect(inventedOnCanvas("1 photo in. 20 ads out.", ["One photo in, 20 ads out"])).toEqual([]);
    expect(inventedOnCanvas("7:03 AM Tuesday, 7 May. Pause ad set 2, cost per lead too high", ["Your ad fixes"])).toEqual([]);
  });
});

describe("the ad's own words on the canvas", () => {
  it("sends back an ad drawn without the words the owner picked (live test 2026-10-02)", async () => {
    const { missingWordsOnCanvas } = await import("../inventedOnCanvas");
    const quoteCard = "We actually got rejected from all the agencies because our ad spend was too little... after 2 months, we hit 2.5x ROAS.\nBlot";
    expect(missingWordsOnCanvas(quoteCard, '"Too small for every agency."')[0]).toMatch(/not on it/);
    expect(missingWordsOnCanvas("Too small\nfor every\nagency.\nBlot", '"Too small for every agency."')).toEqual([]);
    expect(missingWordsOnCanvas("anything", "")).toEqual([]);
  });
});
