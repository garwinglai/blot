import { describe, it, expect } from "vitest";
import { factLines, withMoney } from "../factLines";
import { renderCampaignTail } from "../renderCampaignTail";
import { renderResearchBlock } from "../renderResearchBlock";

const research = {
  product_id: "p1", gathered_at: "2026-09-14T12:00:00Z",
  intake: { daily_budget_cents: 30000, goal: "trial signups", currency: "USD" },
  sections: {
    product: { found: true, title: "Blot", price_display: "$59", margin_pct: 75, break_even_per_sale_cents: 4425, break_even_per_sale_display: "$44.25", missing: [] },
    page: { read: false, reason: "read_failed", site_copy: [] },
    creatives: { shared: [{ asset_id: "a1", kind: "finished_ad", shows: "a chat window" }], references: [] },
    economics: { priced: true, options: [{ objective: "SALES", projected: { cents: 4000, source: "category_research" }, projected_cost_display: "$40" }] },
  },
  gaps: [
    { id: "meta_connection", label: "Meta ad account", why: "past campaigns and pixel data are how the plan uses their real costs", fix: { kind: "panel", href: "/panel/integrations", label: "Connect Meta" } },
    { id: "margin", label: "Profit margin", why: "no break-even without it", fix: { kind: "ask" } },
    { id: "voice", label: "Brand voice", why: "copy should sound like them", fix: { kind: "panel", href: "/panel/brandkit?tab=voice", label: "Add your voice" } },
  ],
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



const CONCEPT = { id: "1a", angle: "Hands off", hook: "Your ads shouldn't need you", idea: "A founder closes the laptop.", angle_index: 0 };
const CHOSEN_CONCEPTS = { version: 1, product_id: "p1", current: 1, versions: [{ n: 1, concepts: [CONCEPT] }], chosen_at: "t", chosen_version: 1, chosen: [CONCEPT], chosen_by: "owner" };
const ANSWERED_IMAGES = { version: 1, product_id: "p1", asked_at: "t", concept_ids: ["1a"], choices: [{ concept_id: "1a", source: "describe", description: "a laptop closing" }] };
const settled = { concepts: CHOSEN_CONCEPTS, images: ANSWERED_IMAGES };



describe("what research could not see", () => {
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



