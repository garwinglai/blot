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

describe("the brand's name on the canvas (live test 2026-10-02)", () => {
  it("sends back a name set three times, and lets twice stand", async () => {
    const { brandRepeatedOnCanvas } = await import("../inventedOnCanvas");
    const shown = "Built for founders\nRejected by agencies? Blot still says yes.\nBlot doesn't care how small you are.\nBlot · online now\nNo retainer.";
    expect(brandRepeatedOnCanvas(shown, "Blot")[0]).toMatch(/set 3 times/);
    expect(brandRepeatedOnCanvas("Blot still says yes.\nBlot · online now", "Blot")).toEqual([]);
    expect(brandRepeatedOnCanvas(shown, null)).toEqual([]);
  });
});

describe("the picture naming the ad's own words (2026-10-03)", () => {
  const research = { sections: {} };
  const concept = (hook, picture) => ({ id: "1", hook, design: { picture, render: "designed", photo: null }, draft: { headline: "h", primary_text: "p", description: "d", cta: "SIGN_UP" } });
  it("is not a screen saying them twice, while a chat bubble still is", () => {
    expect(checkV2Concepts([concept("While you slept.", 'A phone chat. At the top of the image the words "While you slept." Minimal.')], research).join(" ")).not.toMatch(/already says it/);
    expect(checkV2Concepts([concept("While you slept.", 'A phone chat where Blot reads "While you slept." under the time.')], research).join(" ")).toMatch(/already says it/);
  });
});

describe("the logo placed twice (2026-10-03)", () => {
  it("is sent back, once is fine", async () => {
    const { logoPlacedTwice } = await import("../inventedOnCanvas");
    expect(logoPlacedTwice('<img class="avatar" src="LOGO_URL"><footer><img src="LOGO_URL"></footer>')[0]).toMatch(/placed 2 times/);
    expect(logoPlacedTwice('<footer><img src="LOGO_URL"></footer>')).toEqual([]);
  });
});
