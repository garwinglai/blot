import { describe, it, expect } from "vitest";
import { theirPicture, theirShare, THEIRS_AT } from "../theirPicture";

// The owner's message from campaign 5acaa445 (2026-11-20), typos and all.
const TYPED = `Create an ad campaign for me for @Blot . I want to spend $50/day and i want to run 2 ads.

Ad 1 is AI to run meta ads. Image should be split screen. Left side says "AI that runs your meta ads" Underneath that show 2 buttons approve and deny. At the bottom left says 7 day free trial. On the right side, show an ad image for running shoes of your choice. Don't make it a known brand, just draw a generic shoe ad.

Ad 2 i want to target last minute black friday businesses that want to run ads and need help since black friday is going to be busy. Mention black friday is coming, let ai manage your ads while you manage orders.

Ad 3 The angle for this one is blot manages meta ads for users. So every morning there's a notification saying providing update with apporve deny button. I think have someone drinking coffee in their kitchen int eh background. Then bottom half of the screen is a blot notfication of a meta ad analysis with approve and deny button.`;

describe("a picture is carried as the owner's only when it is in their words", () => {
  it("keeps their description copied out, typos fixed or not", () => {
    const ad1 = `Image should be split screen. Left side says "AI that runs your meta ads" Underneath that show 2 buttons approve and deny. At the bottom left says 7 day free trial. On the right side, show an ad image for running shoes of your choice.`;
    const ad3 = "Someone drinking coffee in their kitchen in the background. Then bottom half of the screen is a Blot notification of a Meta ad analysis with approve and deny buttons.";
    expect(theirPicture(ad1, TYPED)).toBe(ad1);
    expect(theirPicture(ad3, TYPED)).toBe(ad3);
  });

  it("drops a picture the chat made up where they described none", () => {
    // What the chat recorded for ad 2, which became a man taping boxes.
    const invented = "Black Friday urgency theme, a busy store owner handling orders while the ads run themselves.";
    expect(theirShare(invented, TYPED)).toBeLessThan(THEIRS_AT);
    expect(theirPicture(invented, TYPED)).toBeNull();
  });

  it("drops a scene of the chat's own, even inside their words", () => {
    expect(theirPicture("A founder at a standing desk in a sunlit loft, a laptop showing a dashboard, coffee in hand.", TYPED)).toBeNull();
  });

  it("holds nothing as theirs with no picture or nothing they typed", () => {
    expect(theirPicture("", TYPED)).toBeNull();
    expect(theirPicture("split screen with a shoe", "")).toBeNull();
  });
});
