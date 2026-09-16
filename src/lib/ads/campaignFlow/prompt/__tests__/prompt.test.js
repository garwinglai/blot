import { describe, it, expect } from "vitest";
import { factLines, withMoney } from "../factLines";
import { renderCampaignTail } from "../renderCampaignTail";
import { renderResearchBlock } from "../renderResearchBlock";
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
    const order = ["{{summary}}", "## What I found", "{{goal_cost}}", "{{budget}}", "{{test}}", "{{buyer}}", "{{ads}}", "{{settings}}", "{{watch_plan}}", "{{next_steps}}", "go_button propose_strategy returned"];
    expect(order.map((s) => tail.indexOf(s))).toEqual(order.map((s) => tail.indexOf(s)).sort((a, b) => a - b));
    expect(order.every((s) => tail.includes(s))).toBe(true);
    expect(tail).toContain("decide what the test has to answer and what judges it, then size the ads to answer it");
  });

});

describe("the product step", () => {
  it("asks the product's details in their own step, before research, and to be told when they're added", () => {
    const productCheck = { gaps: [{ id: "price", label: "Product price", why: "break-even comes from it", fix: { kind: "panel", href: "/panel/products?searchQuery=Blot", label: "Add product price", field: "price" } }] };
    const tail = renderCampaignTail({ phase: PHASES.PRODUCT, productCheck, research: null, closedGaps: ["Profit margin"] });
    expect(tail).toContain("[THIS STEP: product]");
    expect(tail).toContain("Just fixed: Profit margin.");
    expect(tail).toContain("- Product price: break-even comes from it. Fix: added on the product.");
    expect(tail).toContain("tell you they're good to go");
    expect(tail).toContain("[Add product price](/panel/products?searchQuery=Blot) [Continue without these](/action/say?text=Continue%20without%20these)");
    expect(tail).not.toContain("[RESEARCH]");
    expect(tail).not.toContain("Instant Form");
  });

  // Everything added on the product opens the same panel, so it is one button, named by what gets added.
  it("gives every detail added on the product one button", () => {
    const href = "/panel/products?searchQuery=Blot";
    const productCheck = { gaps: [
      { id: "price", label: "Product price", why: "w", fix: { kind: "panel", href, label: "Add product price", field: "price" } },
      { id: "margin", label: "Profit margin", why: "w", fix: { kind: "ask" } },
      { id: "product_url", label: "Product website link", why: "w", fix: { kind: "panel", href, label: "Add product website link", field: "website link" } },
    ] };
    const brief = renderPhaseBrief(PHASES.PRODUCT, { productCheck });
    expect(brief).toContain(`as the last thing in the message: [Add product price and website link](${href}) [Continue without these](/action/say?text=Continue%20without%20these)`);
    expect(brief.match(/\/panel\/products/g)).toHaveLength(1);
  });

  it("names the product details the owner went ahead without, while they are still missing", () => {
    const skipped = { ...research, product_skipped: [{ id: "margin", label: "Profit margin" }, { id: "price", label: "Product price" }], sections: { ...research.sections, product: { ...research.sections.product, missing: ["margin"] } } };
    const tail = renderCampaignTail({ phase: PHASES.STRATEGY, research: skipped });
    expect(tail).toContain("The owner went ahead without these product details: profit margin.");
  });
});

// Where leads go is one decision in its own step, after research and before the other questions.
describe("the strategy, after going ahead from where leads go", () => {
  it("leaves where leads go to Blot", () => {
    const brief = renderPhaseBrief(PHASES.STRATEGY, { wentAheadOn: "destination" });
    expect(brief).toContain("so that is yours to decide");
    expect(brief).toContain("Write the strategy now");
    expect(renderPhaseBrief(PHASES.STRATEGY, {})).not.toContain("so that is yours to decide");
  });

  /** Live 2026-09-16 (454e1ed7): told "you went ahead without" two questions it never asked, and asked one. */
  it("says in the research which questions were never asked, on every later turn too", () => {
    const research = {
      gathered_at: "2026-09-16T00:00:00Z", intake: {}, sections: { product: { title: "Blot" } },
      gaps: [{ id: "customer_lifetime", label: "How long a subscriber stays" }, { id: "lead_value", label: "How many leads become paying customers" }],
      continued_without_at: "2026-09-16T00:00:00Z",
    };
    expect(renderResearchBlock({ ...research, questions_unasked: true }))
      .toContain("Never asked, because the owner went ahead before these questions were put to them: how long a subscriber stays, how many leads become paying customers. Ask each one");
    expect(renderResearchBlock(research)).toContain("The owner chose to go ahead without: how long a subscriber stays");
  });
});

describe("the where-leads-go step", () => {
  const leads = (url) => ({ ...research, sections: { ...research.sections, product: { ...research.sections.product, title: "Blot" }, page: { url, read: Boolean(url) }, economics: { ...research.sections.economics, leads_likely: true } } });

  it("asks only where leads go, with the two answers as its buttons", () => {
    const tail = renderCampaignTail({ phase: PHASES.DESTINATION, research: leads("https://blot.dev") });
    expect(tail).toContain("[RESEARCH]");
    expect(tail).toContain("One decision comes before the other questions: where leads go.");
    expect(tail).toContain("Don't ask anything else yet.");
    expect(tail).toContain("[Send leads to my website](/action/say?text=Send%20leads%20to%20my%20website) [Use an Instant Form](/action/say?text=Use%20an%20Instant%20Form)");
    expect(tail).not.toContain("Continue without these");
  });

  it("with no website link, offers adding it or the form, and to be told once it's on", () => {
    const tail = renderCampaignTail({ phase: PHASES.DESTINATION, research: leads(null) });
    expect(tail).toContain("[Add product website link](/panel/products?searchQuery=Blot) [Use an Instant Form](/action/say?text=Use%20an%20Instant%20Form)");
    expect(tail).toContain("tell you they're good to go");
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
    expect(renderPhaseBrief(PHASES.STRATEGY, { strategy: proposed })).toContain("End every reply with [Approve and write image prompts](/action/go)");
    expect(renderPhaseBrief(PHASES.STRATEGY, { strategy: proposed })).toContain("Its numbers are goals the test works toward");
  });

  it("ends the planned shots with the tab that approves them", () => {
    expect(renderPhaseBrief(PHASES.CREATIVES, { strategy: proposed })).toContain("[Approve and continue to campaign draft](/action/go)");
  });
});
