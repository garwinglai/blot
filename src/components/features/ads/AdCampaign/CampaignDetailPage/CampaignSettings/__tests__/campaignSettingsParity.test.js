import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import CampaignSettings from "../CampaignSettings";
import { seedManualPlan } from "@/lib/ads/plan/seedManualPlan";
import { deepMergePlanData, buildObjectiveUpdate, buildBudgetUpdate } from "@/lib/ads/plan/planEditTransforms";
import { buildV4ViewModel, buildV5ViewModel } from "@/hooks/plan/planViewModel";

/**
 * ⚠️ ONE CAMPAIGN PAGE, WHOEVER BUILT THE CAMPAIGN.
 *
 * A campaign asked for in chat and one started from "+ Campaign" end in the same
 * draft, in the same builder — and this page is where they stopped looking alike.
 * A hand-built draft arrives with the objective empty, and an empty objective got
 * a card of its own above the form (ObjectiveSetupCard): its own heading, its own
 * picker, its own Save button, and its own list of objectives, one entry longer
 * than the one every other surface offers. The field it was standing in for was
 * on the page underneath it the whole time, so the manual path asked the same
 * question twice and read as a different, lesser screen.
 *
 * The rule these lock: the only thing an owner can see that says which path they
 * took is which fields are already filled in.
 *
 * Renders with `react-dom/server` (no jsdom here). JSX is `createElement` because
 * the runner only transforms `.test.js` as plain JS.
 */
const PRODUCT = {
  dbId: "11111111-1111-1111-1111-111111111111",
  title: "Ellie Pad",
  price_cents: 4900,
  margin_percent: 62,
};

/** A hand-built draft as /api/campaigns/draft saves it: nothing decided yet. */
const handBuilt = () => seedManualPlan({ product: PRODUCT });

/** The same draft with the decisions made — the state a Blot-built plan arrives in. */
function decided() {
  const seeded = handBuilt();
  const withObjective = deepMergePlanData(seeded, buildObjectiveUpdate(seeded, "OUTCOME_SALES"));
  const withBudget = deepMergePlanData(
    withObjective,
    buildBudgetUpdate(withObjective, { period: "daily", cents: 10000, durationDays: 14 }),
  );
  return deepMergePlanData(withBudget, { schedule: { duration_days: 14 } });
}

function render(planData) {
  return renderToStaticMarkup(
    h(CampaignSettings, {
      plan: { id: "p1", status: "draft", plan_data: planData },
      vm: buildV4ViewModel(planData),
      v5: buildV5ViewModel(planData),
      isEditable: true,
      updatePlan: async () => null,
    }),
  );
}

/**
 * Every field label and section heading, in render order.
 *
 * ⚠️ FOUND BY data-* HOOK, NEVER BY CLASS STRING. These used to match the
 * label's exact classes, so a design pass that only changed the label's COLOUR
 * failed three tests about which fields render and in what order. What the page
 * looks like is not what these lock.
 */
const labelsOf = (html) =>
  [...html.matchAll(/data-field-label[^>]*>([^<]+)/g)].map((m) => m[1].trim());

const sectionsOf = (html) =>
  [...html.matchAll(/data-section-title[^>]*>([^<]+)/g)].map((m) => m[1].trim());

describe("the campaign page is the same page on both paths", () => {
  it("renders the same sections, in the same order", () => {
    // No identity section: Meta has no identity field on the campaign, so it is
    // edited on the ad, where an owner arriving from Ads Manager looks for it.
    expect(sectionsOf(render(handBuilt()))).toEqual(["Campaign details", "Campaign budget"]);
    expect(sectionsOf(render(handBuilt()))).toEqual(sectionsOf(render(decided())));
  });

  /**
   * ⚠️ EVERY ROW IS ON THE PAGE FROM THE FIRST RENDER, EMPTY OR FILLED. A row
   * that appears only once a value exists is a row that reads as missing on the
   * path that starts blank — and the owner cannot go looking for a setting they
   * have never seen. The one row that is genuinely conditional (A/B test) waits
   * on the PLAN having a budget and a cost per sale to judge, never on who built
   * the campaign, so it is absent from both of these.
   */
  it("renders the same fields, in the same order", () => {
    const empty = labelsOf(render(handBuilt()));
    expect(empty.length).toBeGreaterThan(0);
    expect(labelsOf(render(decided()))).toEqual(empty);
  });

  // "Not worth running here" over a draft with no budget is a default dressed as
  // a read, and its own note says so. It only ever showed on a hand-built draft.
  it("keeps the A/B test read off the page until it has one", () => {
    expect(render(handBuilt())).not.toContain("A/B test");
    expect(render(decided())).not.toContain("A/B test");
  });

  // Asked here the way the budget and the schedule are asked, and asked ONCE
  // since the card above the form went away.
  it("asks the objective as a field, not as a card of its own", () => {
    const html = render(handBuilt());
    expect(labelsOf(html).filter((l) => l === "Campaign objective")).toHaveLength(1);
    expect(html).not.toContain("What is this campaign for?");
    expect(html).not.toContain("Set objective");
    // Empty, and saying so in the field itself.
    expect(html).toContain("Not set");
  });

  it("marks what is missing, and only what is missing", () => {
    // Objective and budget — the two completeness reports on a seed AT CAMPAIGN LEVEL. The
    // schedule is the ad set's gap now (Meta keeps the flight there), and the campaign's own
    // Schedule row is a read-only rollup, so marking it here would ring a field with no
    // control in it.
    expect(render(handBuilt()).match(/Needs your input/g)).toHaveLength(2);
    expect(render(decided())).not.toContain("Needs your input");
  });

  it("never offers an objective the push refuses", () => {
    expect(render(handBuilt())).not.toContain("App promotion");
  });
});
