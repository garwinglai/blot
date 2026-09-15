import { describe, it, expect } from "vitest";
import { factLines, withMoney } from "../factLines";
import { renderCampaignTail } from "../renderCampaignTail";
import { renderPhaseBrief } from "../phaseBrief";
import { PHASES } from "../../phase";

const research = {
  product_id: "p1", gathered_at: "2026-09-14T12:00:00Z",
  intake: { daily_budget_cents: 30000, goal: "trial signups", currency: "USD" },
  sections: {
    product: { found: true, title: "Blot", price_display: "$59", margin_pct: 75, break_even_per_sale_cents: 4425, break_even_per_sale_display: "$44.25", missing: [] },
    page: { read: false, reason: "read_failed", site_copy: [] },
    creatives: { shared: [{ asset_id: "a1", kind: "finished_ad", shows: "a chat window" }], references: [] },
    economics: { priced: true, options: [{ objective: "SALES", projected: { cents: 4000, source: "category_research" }, projected_cost_display: "$40" }] },
  },
  gaps: [{ id: "margin", label: "Profit margin", why: "no break-even without it", fix: { kind: "ask" } }, { id: "voice", label: "Brand voice", why: "copy should sound like them", fix: { kind: "panel", href: "/panel/brandkit?tab=voice", label: "Add your voice" } }],
  blind_to: ["landing_page_unreadable"],
};

describe("factLines", () => {
  it("prints display money, drops raw cents and empty values", () => {
    const lines = factLines(research.sections.product).join("\n");
    expect(lines).toContain("break even per sale: $44.25");
    expect(lines).not.toContain("4425");
    expect(lines).not.toContain("missing");
    expect(factLines(withMoney({ daily_budget_cents: 30000, projected_range_cents: { low: 3200, high: 4800 } })).join("\n")).toBe("daily budget: $300\nprojected range: $32 to $48");
  });
});

describe("renderCampaignTail", () => {
  it("asks only for what intake still needs, with nothing read yet", () => {
    const tail = renderCampaignTail({ phase: PHASES.INTAKE, productTitle: "Blot", intake: { daily_budget_cents: 30000 } });
    expect(tail).toContain("They've said a daily budget of $300");
    expect(tail).toContain("what they want more of");
    expect(tail).not.toContain("which product");
    expect(tail).not.toContain("[RESEARCH]");
  });

  it("puts every gap and its fix in one step, after the research", () => {
    const tail = renderCampaignTail({ phase: PHASES.GAPS, research, productTitle: "Blot", closedGaps: ["Which ad account"], sharedImages: [{ asset_id: "a1", url: "https://x/a1.png" }] });
    expect(tail.indexOf("[RESEARCH]")).toBeLessThan(tail.indexOf("[THIS STEP: gaps]"));
    expect(tail).toContain("[Add your voice](/panel/brandkit?tab=voice)");
    expect(tail).toContain("Could not see: the landing page would not load.");
    expect(tail).toContain("thumbnail url: https://x/a1.png");
    expect(tail).toContain("Just fixed: Which ad account.");
    expect(tail).toContain("(/action/say?text=Continue%20without%20these)");
    expect(tail).toContain("What you found goes in the strategy, not here.");
    expect(tail).not.toMatch(/say done/i);
  });

  it("asks for the strategy to be recorded before it is written", () => {
    const tail = renderCampaignTail({ phase: PHASES.STRATEGY, research: { ...research, gaps: [] } });
    expect(tail).toMatch(/First call propose_strategy/);
    expect(tail).toContain("go_button");
    expect(tail).toContain("then put {{ads}} on its own line");
    expect(tail).toContain("decide what the test has to answer and what judges it, then size the ads and the length to answer it");
    expect(tail).toContain("who the ads talk to, and how that shapes the angles, hooks and copy");
  });

});

describe("a choice the owner makes in the gaps step", () => {
  it("asks the product's details in their own step, before research", () => {
    const productCheck = { gaps: [{ id: "price", label: "Product price", why: "break-even comes from it", fix: { kind: "panel", href: "/panel/products?searchQuery=Blot", label: "Add product price", field: "price" } }] };
    const tail = renderCampaignTail({ phase: PHASES.PRODUCT, productCheck, research: null, closedGaps: ["Profit margin"] });
    expect(tail).toContain("[THIS STEP: product]");
    expect(tail).toContain("Just fixed: Profit margin.");
    expect(tail).toContain("- Product price: break-even comes from it. Fix: added on the product, with the product button.");
    expect(tail).toContain("ask only for these");
    expect(tail).toContain("[Add product price](/panel/products?searchQuery=Blot) [Continue without these](/action/say?text=Continue%20without%20these)");
    expect(tail).not.toContain("[RESEARCH]");
  });

  // Everything added on the product opens the same panel, so it is one button, named by what gets added.
  it("gives every detail added on the product one button, before the Instant Form and going ahead", () => {
    const href = "/panel/products?searchQuery=Blot";
    const productCheck = { gaps: [
      { id: "price", label: "Product price", why: "w", fix: { kind: "panel", href, label: "Add product price", field: "price" } },
      { id: "margin", label: "Profit margin", why: "w", fix: { kind: "ask" } },
      { id: "lead_page", label: "A website for leads", why: "w", fix: { kind: "choice", options: [{ kind: "panel", href, label: "Add product website link", field: "website link" }, { label: "Use an Instant Form", text: "Use an Instant Form" }] } },
    ] };
    const brief = renderPhaseBrief(PHASES.PRODUCT, { productCheck });
    expect(brief).toContain(`in this order, as the last thing in the message: [Add product price and website link](${href}) [Use an Instant Form](/action/say?text=Use%20an%20Instant%20Form) [Continue without these](/action/say?text=Continue%20without%20these)`);
    expect(brief.match(/\/panel\/products/g)).toHaveLength(1);
  });

  it("names the product details the owner went ahead without, while they are still missing", () => {
    const skipped = { ...research, product_skipped: [{ id: "margin", label: "Profit margin" }, { id: "lead_page", label: "A website for leads" }], sections: { ...research.sections, product: { ...research.sections.product, missing: ["margin"], url: "https://blot.dev" } } };
    const tail = renderCampaignTail({ phase: PHASES.STRATEGY, research: skipped });
    expect(tail).toContain("The owner went ahead without these product details: profit margin.");
  });

  it("lays out both sides and gives each as a button", () => {
    const gap = { id: "lead_destination", label: "Where leads go", why: "both have a cost", fix: { kind: "choice", options: [{ label: "Send them to blot.dev", text: "Send leads to my website" }, { label: "Use an Instant Form", text: "Use an Instant Form" }] } };
    const brief = renderPhaseBrief(PHASES.GAPS, { research: { gaps: [gap] } });
    expect(brief).toContain("- Where leads go: both have a cost. Fix: lay out both sides, then give each as a button on its own line: [Send them to blot.dev](/action/say?text=Send%20leads%20to%20my%20website) [Use an Instant Form](/action/say?text=Use%20an%20Instant%20Form).");
  });

  it("gives a side that opens a panel as that panel's button", () => {
    const gap = { id: "lead_page", label: "A page for leads", why: "no link", fix: { kind: "choice", options: [{ label: "Add the page link", href: "/panel/products?searchQuery=Blot" }, { label: "Use an Instant Form", text: "Use an Instant Form" }] } };
    expect(renderPhaseBrief(PHASES.GAPS, { research: { gaps: [gap] } })).toContain("[Add the page link](/panel/products?searchQuery=Blot) [Use an Instant Form](/action/say?text=Use%20an%20Instant%20Form)");
  });
});

describe("renderPhaseBrief", () => {
  const proposed = { version: 2, product_id: "p1", current: 1, versions: [{ n: 1, strategy: { ads: [{ creative_source: "generate" }] } }], agreed_at: null };

  it("has the strategy revised when a skipped answer comes in", () => {
    expect(renderPhaseBrief(PHASES.STRATEGY, { strategy: proposed, closedGaps: ["How long a subscriber stays"] })).toContain("They just gave you what was open (How long a subscriber stays)");
    expect(renderPhaseBrief(PHASES.STRATEGY, { strategy: proposed })).not.toContain("They just gave you");
  });

  /** Live 2026-09-14: an answer to "why that budget?" had no tab, so "looks good, go ahead" after it wasn't taken as a go. */
  it("keeps the approve tab on every reply while the strategy waits", () => {
    expect(renderPhaseBrief(PHASES.STRATEGY, { strategy: proposed })).toContain("End every reply with [Approve and draft the ad images](/action/go)");
    expect(renderPhaseBrief(PHASES.STRATEGY, { strategy: proposed })).toContain("Its numbers are goals the test works toward");
  });

  it("ends the planned shots with the tab that approves them", () => {
    expect(renderPhaseBrief(PHASES.CREATIVES, { strategy: proposed })).toContain("[Approve and continue to campaign draft](/action/go)");
  });
});
