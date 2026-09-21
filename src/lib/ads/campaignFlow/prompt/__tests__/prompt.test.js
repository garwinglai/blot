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

const AD = {
  angle: "Hands off", angle_strategy: "time_effort", buyer_reason: "no time to run it", awareness: "solution_aware",
  hook: "Your ads shouldn't need you", primary_text: "Blot runs them.", headline: "Ads that run themselves",
  creative_source: "generate", asset_id: null, from_owner: false, picture_direction: "",
};
const WRITTEN_ANGLES = { version: 1, product_id: "p1", current: 1, versions: [{ n: 1, at: "2026-09-18T00:00:00Z", ads: [AD] }] };
const AGREED_ANGLES = { ...WRITTEN_ANGLES, agreed_at: "t", agreed_version: 1, agreed_owner_said: "Looks good" };

describe("renderCampaignTail", () => {
  it("asks only for what intake still needs, with nothing read yet", () => {
    const tail = renderCampaignTail({ phase: PHASES.INTAKE, productTitle: "Blot", intake: { daily_budget_cents: 30000 } });
    expect(tail).toContain("They've said a daily budget of $300");
    expect(tail).toContain("what they want more of");
    expect(tail).not.toContain("which product");
    expect(tail).not.toContain("[RESEARCH]");
  });

  /**
   * ⚠️ IT IS A QUESTION, NOT A BRIEFING. Two dogfood passes bracketed this. Bare questions
   * told the owner nothing; the fix overcorrected into a tour of the steps, which is a
   * product explaining itself to someone who has already decided to use it.
   */
  it("opens with one line and then asks, with no tour of the process", () => {
    const tail = renderCampaignTail({ phase: PHASES.INTAKE, productTitle: "Blot", productType: "subscription", intake: {} });
    expect(tail).toContain("Open with one short line");
    expect(tail).toContain("No tour of the steps");
    expect(tail).toContain("what they want to spend a day");
    // The reassurance belongs where something is actually about to happen, not here.
    expect(tail).not.toMatch(/Nothing reaches Meta/);
  });

  /**
   * ⚠️ THE EXAMPLES ARE THE PRODUCT'S, NOT A LIST THAT FITS ANYTHING. "Signups, free
   * trials, demos" for a subscription says something was read; the same list for a dog bed
   * says nothing was.
   */
  it("draws the goal examples from what the product is", () => {
    const sub = renderCampaignTail({ phase: PHASES.INTAKE, productTitle: "Blot", productType: "subscription", intake: {} });
    expect(sub).toContain("(a subscription)");
    expect(sub).toContain("signups, free trials, demo requests");

    const physical = renderCampaignTail({ phase: PHASES.INTAKE, productTitle: "Leo Bed", productType: "physical_product", intake: {} });
    expect(physical).toContain("purchases, first orders");
    expect(physical).not.toContain("free trials");

    const service = renderCampaignTail({ phase: PHASES.INTAKE, productTitle: "Fitting", productType: "service", intake: {} });
    expect(service).toContain("enquiries, bookings, consultation requests");
  });

  // An unknown type must not fall back to a list that fits nothing.
  it("asks Blot to ground them itself when the type is unknown", () => {
    const tail = renderCampaignTail({ phase: PHASES.INTAKE, productTitle: "Leo Bed", intake: {} });
    expect(tail).toContain("never a generic list");
  });

  // One answer still missing is not a fresh start: opening again is a form, and so is
  // offering examples for a question they have already answered.
  it("does not re-open or re-prompt an answer they gave", () => {
    const tail = renderCampaignTail({ phase: PHASES.INTAKE, productTitle: "Blot", productType: "subscription", intake: { goal: "trial signups" } });
    expect(tail).not.toContain("Open with one short line");
    expect(tail).not.toContain("signups, free trials, demo requests");
    expect(tail).toContain("what they want to spend a day");
  });

  /**
   * ⚠️ GUIDANCE READ AS COPY. This brief used to carry `"You pick" is a real answer to
   * budget or goal.` and Blot printed it verbatim as the last line of the message.
   */
  it("tells Blot what to do with a deferred answer without handing it a sentence to say", () => {
    const tail = renderCampaignTail({ phase: PHASES.INTAKE, productTitle: "Blot", intake: {} });
    expect(tail).not.toContain('"You pick"');
    expect(tail).toContain("Never offer it");
  });

  /**
   * ⚠️ ONLY THE BLOCKING GAPS ARE ASKED. A brand voice or a margin in this message is the
   * questionnaire the one-shot removed — those reach the owner in the handoff instead.
   */
  it("asks only the gaps that stop the build, after the research", () => {
    const tail = renderCampaignTail({ phase: PHASES.GAPS, research, productTitle: "Blot", closedGaps: ["Which ad account"], sharedImages: [{ asset_id: "a1", url: "https://x/a1.png" }] });
    expect(tail.indexOf("[RESEARCH]")).toBeLessThan(tail.indexOf("[THIS STEP: gaps]"));
    expect(tail).toContain("[Connect Meta](/panel/integrations)");
    expect(tail).not.toContain("[Add your voice](/panel/brandkit?tab=voice)");
    expect(tail).not.toContain("- Profit margin:");
    expect(tail).toContain("Could not see: the landing page would not load.");
    expect(tail).toContain("thumbnail url: https://x/a1.png");
    expect(tail).toContain("Just fixed: Which ad account.");
    expect(tail).toContain("(/action/say?text=Continue%20without%20these)");
    expect(tail).toContain("You work out the ads with them the moment they answer or go ahead.");
    expect(tail).not.toMatch(/say done/i);
  });

  it("writes the strategy and builds it in the same step", () => {
    const tail = renderCampaignTail({ phase: PHASES.BUILD, research: { ...research, gaps: [] } });
    expect(tail).toMatch(/Call propose_strategy with the whole strategy/);
    expect(tail).toContain("Then call build_campaign");
    expect(tail).toContain("decide what the test has to answer and what judges it");
    // The blueprint was put up for approval; there is nothing to approve now.
    expect(tail).not.toMatch(/\/action\/go/);
  });

  /**
   * ⚠️ THE ADS ARE THE OWNER'S WORDS. They read and agreed them one step earlier, so the
   * strategy has to carry them through unchanged — a rewrite here ships an ad nobody saw.
   */
  it("carries the agreed ads into the strategy rather than writing new ones", () => {
    const tail = renderCampaignTail({ phase: PHASES.BUILD, research: { ...research, gaps: [] }, angles: AGREED_ANGLES });
    expect(tail).toContain("[ADS]");
    expect(tail).toContain("Pass the set in [ADS] into propose_strategy EXACTLY as recorded");
    expect(tail.indexOf("[ADS]")).toBeLessThan(tail.indexOf("[THIS STEP: build]"));
  });

  describe("the ads step", () => {
    it("writes the set and puts it up with a thumbnail for their own images", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research, sharedImages: [{ asset_id: "a1", url: "https://x/a1.png" }] });
      expect(tail).toContain("[THIS STEP: angles]");
      expect(tail).toContain("Call propose_ad_angles with the whole set");
      expect(tail).toContain("![thumb:<short name>](<thumbnail url>)");
      expect(tail).toContain("only the angles");
      expect(tail).toContain("[Approve these ads and build the campaign](/action/go)");
      // Nothing is planned yet, so nothing here may price or build.
      expect(tail).not.toContain("propose_strategy");
      expect(tail).not.toContain("build_campaign");
    });

    // The repo's scar: a picture described in chat and generated from something else
    // collects agreement for an ad that never existed.
    it("forbids describing a picture it has not made", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research });
      expect(tail).toContain("no description of the shot");
    });

    /**
     * ⚠️ THE ANGLES ARE THE WHOLE MESSAGE. Dogfooded 2026-09-19: the set arrived with the
     * primary text, the headline, page load times and budget numbers around it, which
     * buries the one decision being asked for. The copy is written and on file; the
     * findings belong in the handoff once there is a draft to hand over.
     */
    it("keeps the copy out of the message", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research });
      expect(tail).toContain("only the angles");
      expect(tail).toContain("NOT IN THIS MESSAGE: the primary text or the headline");
    });

    /**
     * ⚠️ THE REAL FIX IS THAT IT CANNOT SEE THEM. Telling a model not to mention a pricing
     * table sitting in its own context is one instruction against every other instruction.
     * These assert the data is absent, which is the thing that actually holds.
     */
    it("is not handed the costs, the account or the page's own problems", () => {
      const full = { ...research, sections: { ...research.sections,
        account: { meta: { connected: true } },
        page: { read: true, url: "https://blot.dev", summary: "A subscription for ads", speed: "slow: 3.8s to show the main content on a phone", findings: [{ issue: "Slow on phones", fix: "Trim scripts" }], site_copy: [{ url: "https://blot.dev", text: "Ads that run themselves" }] },
      } };
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research: full });

      expect(tail).not.toContain("PRICING");
      expect(tail).not.toContain("META ACCOUNT");
      expect(tail).not.toContain("3.8s");
      expect(tail).not.toContain("Slow on phones");
      expect(tail).not.toContain("$300");

      // What writes an ad is all still there.
      expect(tail).toContain("A subscription for ads");
      expect(tail).toContain("Ads that run themselves");
      expect(tail).toContain("PRODUCT");
    });

    // The build and the handoff get all of it, which is where the owner finally hears it.
    it("hands the build everything the ads step was spared", () => {
      const full = { ...research, sections: { ...research.sections,
        account: { meta: { connected: true } },
        page: { read: true, url: "https://blot.dev", speed: "slow: 3.8s to show the main content on a phone", findings: [{ issue: "Slow on phones", fix: "Trim scripts" }] },
      } };
      const tail = renderCampaignTail({ phase: PHASES.BUILD, research: full, angles: AGREED_ANGLES });
      expect(tail).toContain("PRICING");
      expect(tail).toContain("META ACCOUNT");
      expect(tail).toContain("3.8s");
      expect(tail).toContain("Slow on phones");
    });

    // A thumbnail for an ad whose picture does not exist yet is a picture of nothing.
    it("shows a thumbnail only for an image they shared", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research });
      expect(tail).toContain("ONLY for an ad running an image they shared with you");
    });

    it("does not rewrite a set already on record", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research, angles: WRITTEN_ANGLES });
      expect(tail).toContain("Do NOT write it again");
      expect(tail).toContain("[ADS]");
      expect(tail).not.toContain("Call propose_ad_angles with the whole set.");
    });
  });

  /**
   * The handoff replaces three steps, so it has to carry what they used to surface.
   */
  it("hands the draft over with what it assumed and what is left to fix", () => {
    const tail = renderCampaignTail({ phase: PHASES.BUILD, research });
    expect(tail).toContain("WHAT YOU DON'T HAVE");
    expect(tail).toContain("- Profit margin: no break-even without it.");
    expect(tail).toContain("- Brand voice: copy should sound like them.");
    expect(tail).toContain("What to fix before it launches");
    expect(tail).toContain("marked unfinished until a link is entered in their Destination");
    expect(tail).toContain("do NOT restate the strategy");
    // The analysis held back from the questions and the angles has to land somewhere.
    expect(tail).toContain("THIS IS WHERE EVERYTHING YOU HELD BACK GOES");
    expect(tail).toContain("The page read, the budget maths");
  });

  // A turn that timed out after propose_strategy recorded must not pay for it twice.
  it("does not rewrite a strategy already on record", () => {
    const strategy = {
      version: 2, product_id: "p1", current: 1,
      versions: [{ n: 1, at: "2026-09-18T00:00:00Z", strategy: { objective: "SALES", ads: [], findings: [] }, math: {}, warnings: [] }],
    };
    const tail = renderCampaignTail({ phase: PHASES.BUILD, research: { ...research, gaps: [] }, strategy });
    expect(tail).toContain("do NOT write it again. Call build_campaign now");
    expect(tail).not.toMatch(/Call propose_strategy with the whole strategy/);
  });
});

describe("the product step", () => {
  it("asks the product's details in their own step, before research, and to be told when they're added", () => {
    const productCheck = { gaps: [{ id: "price", label: "Product price", why: "break-even comes from it", fix: { kind: "panel", href: "/panel/products?searchQuery=Blot", label: "Add product price", field: "price" } }] };
    const tail = renderCampaignTail({ phase: PHASES.PRODUCT, productCheck, research: null, closedGaps: ["Profit margin"] });
    expect(tail).toContain("[THIS STEP: product]");
    expect(tail).toContain("Just fixed: Profit margin.");
    expect(tail).toContain("- Product price: break-even comes from it.");
    expect(tail).toContain("tell you when they're done and you'll carry on");
    // They can also just type the number, which is often quicker than opening a panel.
    expect(tail).toContain("type the numbers here instead");
    expect(tail).toContain("[Add product price](/panel/products?searchQuery=Blot) [Continue without these](/action/say?text=Continue%20without%20these)");
    expect(tail).not.toContain("[RESEARCH]");
    /**
     * ⚠️ A DETAIL THEY HAVE ALREADY FILLED IN MUST NOT BE ASKED FOR. Live 2026-09-19: a
     * product with its website link set was asked for one anyway, because this brief
     * carried the link line unconditionally. Only `price` is missing here.
     */
    expect(tail).not.toContain("website link");
    expect(tail).toContain("Ask for THESE AND ONLY THESE");
  });

  it("explains the website link only when it is the one missing", () => {
    const urlGap = { id: "product_url", label: "Product website link", why: "the ads send people to it", fix: { kind: "panel", href: "/panel/products", label: "Add product website link", field: "website link" } };
    const tail = renderCampaignTail({ phase: PHASES.PRODUCT, productCheck: { gaps: [urlGap] }, research: null });
    expect(tail).toContain("The website link is the one that is optional.");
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
    const tail = renderCampaignTail({ phase: PHASES.BUILD, research: skipped });
    expect(tail).toContain("The owner went ahead without these product details: profit margin.");
  });
});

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

describe("renderPhaseBrief", () => {
  /**
   * ⚠️ NO STEP ASKS THE OWNER TO APPROVE ANYTHING. Two did: the strategy blueprint and the
   * image prompts. Both went, and a /action/go anywhere in a build brief would put a button
   * under a turn that has already built the thing.
   */
  it("offers no approval button on any step", () => {
    const research = { gathered_at: "t", intake: {}, sections: {}, gaps: [] };
    for (const phase of [PHASES.INTAKE, PHASES.PRODUCT, PHASES.GAPS, PHASES.BUILD]) {
      expect(renderPhaseBrief(phase, { research, productCheck: { gaps: [] } }), phase).not.toContain("/action/go");
    }
  });

  it("renders nothing for a step that no longer exists", () => {
    expect(renderPhaseBrief("destination", {})).toBe("");
    expect(renderPhaseBrief("strategy", {})).toBe("");
    expect(renderPhaseBrief("creatives", {})).toBe("");
  });
});
