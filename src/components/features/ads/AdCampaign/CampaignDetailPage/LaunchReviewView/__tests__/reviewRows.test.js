import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import AiLabelRow from "../AiLabelRow";
import AdvisoryRow from "../AdvisoryRow";
import LaunchSummaryCard from "../LaunchSummaryCard";
import AiLabelStep from "../../LaunchProgressModal/AiLabelStep";
import LaunchNextSteps from "../../LaunchProgressModal/LaunchNextSteps";

describe("AiLabelRow", () => {
  it("counts the ads, because before the push they have no Meta names yet", () => {
    const html = renderToStaticMarkup(h(AiLabelRow, { count: 2, total: 3 }));
    expect(html).toContain("2 of 3");
    expect(html).toContain("after launch");
  });

  it("says all of them when every picture is Blot's", () => {
    expect(renderToStaticMarkup(h(AiLabelRow, { count: 3, total: 3 }))).toContain("all 3");
  });

  it("renders nothing when every picture is the owner's own", () => {
    expect(renderToStaticMarkup(h(AiLabelRow, { count: 0, total: 3 }))).toBe("");
  });
});

describe("AiLabelStep", () => {
  const ads = [{ name: "Pain | Image | 09-21-2026", ids: ["120250456996570214"] }];

  // The WHAT: the box as Ads Manager draws it, and the one reason that changes
  // behaviour. The steps live next to it, not in it.
  it("shows the box to look for and why it matters", () => {
    const html = renderToStaticMarkup(h(AiLabelStep, { ads, total: 2 }));
    expect(html).toContain("Tick the AI box on 1 of 2 ads");
    expect(html).toContain("Ad includes media created or edited with AI");
    expect(html).toContain("Meta needs this checked for AI generated images or they may reject your ads.");
  });

  it("names the single ad instead of saying \"all 1\"", () => {
    expect(renderToStaticMarkup(h(AiLabelStep, { ads, total: 1 })))
      .toContain("Tick the AI box on your ad");
  });

  it("says all of them when every ad needs it", () => {
    const html = renderToStaticMarkup(h(AiLabelStep, {
      ads: [{ name: "a", ids: ["1"] }, { name: "b", ids: ["2"] }], total: 2,
    }));
    expect(html).toContain("Tick the AI box on all 2 ads");
  });

  it("stays out of the way when no ad needs it", () => {
    expect(renderToStaticMarkup(h(AiLabelStep, { ads: [], total: 3 }))).toBe("");
  });
});

describe("LaunchNextSteps", () => {
  const ads = [{ name: "Pain | Image | 09-21-2026", ids: ["120250456996570214"] }];

  // ⚠️ /manage/ads/edit/standalone, not /manage/ads — the plain ads URL lands on
  // the whole account's ad list with a row selected, which is the hunt this link
  // exists to remove.
  it("opens Meta's ad EDITOR on the ad, not the ads list", () => {
    const html = renderToStaticMarkup(h(LaunchNextSteps, {
      ads, adAccountId: "act_1100910305500762", businessId: "1450764776046552",
    }));
    expect(html).toContain("adsmanager.facebook.com/adsmanager/manage/ads/edit/standalone");
    expect(html).toContain("act=1100910305500762");
    expect(html).toContain("business_id=1450764776046552");
    expect(html).toContain("selected_ad_ids=120250456996570214");
    expect(html).toContain("current_step=0");
  });

  it("still links without a business id, which personal ad accounts have none of", () => {
    const html = renderToStaticMarkup(h(LaunchNextSteps, {
      ads, adAccountId: "act_1549034349341999", businessId: null,
    }));
    expect(html).toContain("manage/ads/edit/standalone");
    expect(html).not.toContain("business_id");
  });

  it("selects every Meta ad sharing one name in a single link", () => {
    const html = renderToStaticMarkup(h(LaunchNextSteps, {
      ads: [{ name: "Pain | Image | 09-21-2026", ids: ["1", "2", "3"] }], adAccountId: "act_9",
    }));
    expect(html).toContain("selected_ad_ids=1%2C2%2C3");
  });

  // ⚠️ The campaign lands PAUSED. A modal that stops at "done" gets closed on a
  // campaign that never runs.
  it("ends on going live, because nothing spends until they do", () => {
    const html = renderToStaticMarkup(h(LaunchNextSteps, { ads, adAccountId: "act_9" }));
    expect(html).toContain("Go live now");
    expect(html).toContain("Nothing spends until you do.");
  });

  it("numbers from one when no ad needs the AI box", () => {
    const html = renderToStaticMarkup(h(LaunchNextSteps, { ads: [], adAccountId: "act_9" }));
    expect(html).toContain("Open your ads in Meta and check they look right.");
    expect(html).not.toContain("tick the box");
    // The markers themselves, not "p-3.5" in a class name.
    const markers = [...html.matchAll(/>(\d)\.<\/span>/g)].map((m) => m[1]);
    expect(markers).toEqual(["1", "2"]);
  });

  it("does not tell an already-live campaign to go live", () => {
    const html = renderToStaticMarkup(h(LaunchNextSteps, { ads, adAccountId: "act_9", alreadyLive: true }));
    expect(html).not.toContain("Go live now");
  });

  it("points a held push at the Meta app approval instead of the button", () => {
    const html = renderToStaticMarkup(h(LaunchNextSteps, { ads, adAccountId: "act_9", canGoLive: false }));
    expect(html).toContain("Meta app is approved");
    expect(html).not.toContain("Go live now");
  });
});

describe("AdvisoryRow", () => {
  it("leads with the finding and keeps the steps for the aside", () => {
    const html = renderToStaticMarkup(h(AdvisoryRow, {
      advisory: {
        id: "destination_findings",
        title: "3 things to fix on your landing page",
        why: "Blot read this page before building the plan.",
        url: "https://blot.dev",
        steps: ["The page loads in 4.4s on a phone."],
      },
    }));
    expect(html).toContain("Landing page");
    expect(html).toContain("3 things to fix on your landing page");
    // Collapsed by default: a wall of findings is what made the page unscannable.
    expect(html).not.toContain("The page loads in 4.4s");
  });
});

describe("LaunchSummaryCard", () => {
  it("states what the push creates, pluralized", () => {
    const html = renderToStaticMarkup(h(LaunchSummaryCard, {
      planData: { budget_cents: 150000, budget_period: "daily", schedule: { duration_days: 30 } },
      campaignsCount: 1, adSetsCount: 1, adsCount: 2,
    }));
    expect(html).toContain("30 days");
    expect(html).toContain("1 campaign · 1 ad set · 2 ads");
    expect(html).toContain("Everything goes to Meta paused.");
  });

  it("renders nothing without a plan", () => {
    expect(renderToStaticMarkup(h(LaunchSummaryCard, { planData: null }))).toBe("");
  });
});
