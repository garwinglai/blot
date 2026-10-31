import { describe, it, expect } from "vitest";
import { factLines, withMoney } from "../factLines";
import { renderCampaignTail } from "../renderCampaignTail";
import { renderResearchBlock } from "../renderResearchBlock";
import { renderPhaseBrief } from "../phaseBrief";
import { PHASES } from "../../phase";
import { renderPanelGapAsks } from "../renderPanelGapAsks";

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

/**
 * ⚠️ THE OFFER STEP GOT NO RESEARCH AT ALL, AND SO IT ASKED FOR WHAT IT HELD. Live
 * 2026-09-23 the owner typed "i want to offer 20% off" and Blot answered with a budget
 * read and "what does Blot charge per month?" — while the record said $59, 75% margin and
 * $44.25 break-even, figures Blot had used to price the campaign in the very same reply.
 *
 * It is a one-question step, so it is shown one question's worth: what the thing is, what
 * it sells for, what their page already advertises. Everything a step cannot see is
 * something it cannot volunteer, which is the rule the creative scope was cut on too.
 */
/**
 * ⚠️ THE WORK HAPPENS BEFORE THE FIRST WORD, AND NOTHING USED TO SAY SO. "Create a campaign
 * for @Blot with a $50/day budget looking for more signups" closes the intake, checks the
 * product, scrapes and audits the page, reads the ad account and prices every candidate
 * objective — then whichever step inherits that turn writes the first thing the owner ever
 * reads. Live 2026-09-23 the offer step inherited it and opened with "The 7-day free trial
 * is already on your landing page, so it'll be in the copy either way": no sign the budget
 * had been heard, no sign anything had been read, and an argument about a trial the owner
 * had never mentioned.
 */
describe("the first thing Blot says about a campaign", () => {
  const READ = {
    ...research,
    intake: { daily_budget_cents: 5000, goal: "signups", currency: "USD" },
    sections: {
      ...research.sections,
      page: { read: true, url: "https://blot.dev", findings: [{ issue: "slow", fix: "compress" }], promotion: null },
      brand: { found: true, missing: [] },
      account: { meta: { connected: true, account_name: "Blot Ads" }, past: { count: 6, used_count: 4 }, pixel: {}, missing: [] },
    },
  };
  const opens = (phase, over = {}) => renderCampaignTail({
    phase, research: READ, productTitle: "Blot", firstFlowTurn: true, ...over,
  });

  it("says back what they asked for", () => {
    const tail = opens(PHASES.OFFER);
    expect(tail).toContain("[OPENING]");
    expect(tail).toContain("a campaign for Blot, $50 a day, going after signups");
  });

  it("names the sources it read, on whichever step inherits the turn", () => {
    for (const phase of [PHASES.OFFER, PHASES.GAPS, PHASES.ANGLE_PICK]) {
      const tail = opens(phase);
      expect(tail).toContain("their landing page");
      expect(tail).toContain("their ad account");
      expect(tail).toContain("the campaigns they have already run");
      // ⚠️ ONE LINE MEANS A CLAUSE, NOT AN INVENTORY. The list is capped so the
      // acknowledgement cannot turn into the tour it exists to avoid.
      expect(tail).not.toContain("their brand kit");
    }
  });

  /**
   * A finding here is a finding in the wrong message, and a count is the first number the
   * owner has seen Blot put on their business arriving with no plan to make sense of it.
   * Both belong in the handoff, once there is a draft for them to be about.
   */
  it("hands over no finding and no count to open with", () => {
    const tail = opens(PHASES.OFFER).split("[THIS STEP:")[0];
    expect(tail).toContain("report nothing they said");
    expect(tail).not.toContain("6 ");
    expect(tail).not.toMatch(/slow|compress/);
  });

  // The other scar: the first fix for a bare intake question was a tour of the steps.
  it("does not turn the acknowledgement into a tour", () => {
    const tail = opens(PHASES.OFFER);
    expect(tail).toContain("No list, no heading, no tour of the steps to come");
    expect(tail).not.toMatch(/Nothing reaches Meta/);
  });

  it("says nothing has been read when nothing has", () => {
    const tail = renderCampaignTail({
      phase: PHASES.PRODUCT, productTitle: "Blot", firstFlowTurn: true,
      intake: { daily_budget_cents: 5000, goal: "signups", currency: "USD" },
      productCheck: { gaps: [{ id: "margin", label: "Profit margin", why: "no break-even without it" }] },
    });
    expect(tail).toContain("Nothing has been read yet");
    expect(tail).not.toContain("their landing page");
  });

  // Owner call 2026-09-30: no check in code hunts for one kind of difference. Blot is told
  // to surface any it sees, before the ads are written and again in the handoff.
  it("tells Blot to surface what its sources disagree on, first turn and handoff", () => {
    expect(opens(PHASES.GAPS)).toContain("WHEN WHAT YOU READ DISAGREES");
    expect(opens(PHASES.GAPS, { firstFlowTurn: false })).not.toContain("WHEN WHAT YOU READ DISAGREES");
  });

  // Every later turn of the flow is mid-conversation, and an opening printed twice is
  // worse than one printed never.
  it("opens once and never again", () => {
    expect(opens(PHASES.OFFER, { firstFlowTurn: false })).not.toContain("[OPENING]");
    expect(opens(PHASES.GAPS, { firstFlowTurn: false })).not.toContain("[OPENING]");
  });

  /**
   * ⚠️ EVERY LATER STEP SAYS IT HEARD THE LAST ANSWER. Live 2026-09-28 "No offer running" was
   * followed by "Two numbers would sharpen the plan before I build it." — nothing to show the
   * answer landed. The first turn has [OPENING] instead, so never both.
   */
  it("acknowledges the last answer on every later step, and never alongside the opening", () => {
    for (const phase of [PHASES.PRODUCT, PHASES.OFFER, PHASES.GAPS]) {
      expect(opens(phase, { firstFlowTurn: false }), phase).toContain("[THEIR LAST ANSWER]");
    }
    expect(opens(PHASES.OFFER)).not.toContain("[THEIR LAST ANSWER]");
    expect(opens(PHASES.OFFER, { firstFlowTurn: false })).toContain('no stock opener like "Got it"');
    // Assembled messages discard reply text, so the line would ask for words nobody reads.
    for (const phase of [PHASES.ANGLE_PICK, PHASES.CONCEPTS, PHASES.IMAGES]) {
      expect(opens(phase, { firstFlowTurn: false }), phase).not.toContain("[THEIR LAST ANSWER]");
    }
  });

  // "It sharpens the plan" names no use for the number. The asks say what each answer decides.
  it("makes the gaps and product asks say what each answer is for", () => {
    // A typed ask beside the button, so the model writes the asks (a button alone is printed in code).
    const typed = { id: "lead_value", label: "How many leads become paying customers", why: "a lead is not a sale", fix: { kind: "ask" } };
    const gaps = opens(PHASES.GAPS, { firstFlowTurn: false, research: { ...READ, gaps: [...(READ.gaps || []), typed] } });
    expect(gaps).toContain("SAY WHAT EACH ANSWER IS FOR, EXPLICITLY");
    expect(gaps).toContain("what these answers are FOR on this campaign");
    expect(gaps).not.toContain("One line of context");
  });

  /**
   * ⚠️ INTAKE OWNS ITS OWN. That step can be asked twice — an answer that comes back
   * unreadable reopens it — and it has nothing saved to tell the two turns apart, so the
   * flow-level flag would print the acknowledgement again on the second ask.
   */
  it("leaves the intake step's opening to the intake step", () => {
    const tail = renderCampaignTail({ phase: PHASES.INTAKE, productTitle: "Blot", intake: {}, firstFlowTurn: true });
    expect(tail).not.toContain("[OPENING]");
    expect(tail).toContain("Open with one short line");
  });
});

describe("what the offer step is shown", () => {
  const discounted = { ...research, sections: { ...research.sections, page: { ...(research.sections?.page || {}), site_copy: [{ text: "Get 20% off your first month." }] } } };
  const tail = () => renderCampaignTail({ phase: PHASES.OFFER, research: discounted, productTitle: "Blot" });

  it("shows the price, so it cannot ask for it", () => {
    expect(tail()).toContain("$59");
  });

  it("says out loud that these are not to be asked for", () => {
    expect(tail()).toMatch(/do not ask for any of them/i);
  });

  /**
   * The costs are the budget essay this step kept writing instead of asking its question,
   * the gaps are the next step's to put, and the account has nothing to do with an offer.
   */
  it("withholds the costs, the open questions and the account", () => {
    const out = tail();
    expect(out).not.toContain("$40");
    expect(out).not.toContain("Profit margin");
    expect(out).not.toContain("Meta ad account");
  });

  it("still asks its one question, about the discount on their page", () => {
    const out = renderCampaignTail({ phase: PHASES.OFFER, research: discounted, productTitle: "Blot" });
    expect(out).toContain('Their page shows money off: "Get 20% off your first month"');
    expect(out).toMatch(/Ask ONE question: should the ads use it\?/);
    expect(out).toContain("the only thing you put to them this turn");
  });

  /**
   * ⚠️ THE ONE STEP WITH NO SHAPE, AND IT SHOWED. Intake, product, gaps and assets all say
   * where the ask sits and that nothing else is bold. This one said only "ask one
   * question", so live it came back as a paragraph with the question folded into the middle
   * of the second sentence: nothing to scan, and nothing that reads as a question.
   */
  it("puts the ask on its own bold line, like every other step", () => {
    const out = tail();
    expect(out).toContain("the ask on its own line, in bold");
    expect(out).toContain("ending in a question mark");
    expect(out).toContain("nothing else in the message is bold");
  });

  it("says why a discount is checked, and that the rest is used without asking", () => {
    const out = tail();
    expect(out).toContain("a discount changes what a sale can cost them");
    expect(out).toMatch(/why you are checking/i);
    expect(out).toContain("Do not price it");
    expect(out).toContain("you will use where it fits, without asking");
  });

  // Owner call 2026-09-29: both answers are taps, matched with no model call. Code prints them
  // (withStepWayOut), so the brief names them and never asks the model to write them.
  it("names both answers and leaves the buttons to the code", () => {
    expect(tail()).toContain("Use it in the ads and Leave it out, print under your message on their own: never write them");
    expect(tail()).not.toContain("/action/say?text=Use%20it");
  });
});

const CONCEPT = { id: "1a", angle: "Hands off", hook: "Your ads shouldn't need you", idea: "A founder closes the laptop.", angle_index: 0 };
const CHOSEN_CONCEPTS = { version: 1, product_id: "p1", current: 1, versions: [{ n: 1, concepts: [CONCEPT] }], chosen_at: "t", chosen_version: 1, chosen: [CONCEPT], chosen_by: "owner" };
const ANSWERED_IMAGES = { version: 1, product_id: "p1", asked_at: "t", concept_ids: ["1a"], choices: [{ concept_id: "1a", source: "describe", description: "a laptop closing" }] };
const settled = { concepts: CHOSEN_CONCEPTS, images: ANSWERED_IMAGES };

describe("renderCampaignTail", () => {
  it("asks only for what intake still needs, with nothing read yet", () => {
    const tail = renderCampaignTail({ phase: PHASES.INTAKE, productTitle: "Blot", intake: { daily_budget_cents: 30000 } });
    expect(tail).toContain("They've said a daily budget of $300");
    // Live 2026-09-28 "$50/day" got back a bare question with no sign the budget landed.
    expect(tail).toContain("say back what they have already given you");
    expect(tail).toContain("The goal decides what Meta is told to go and find");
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
   * ⚠️ ONE ASK PER LINE. The brief used to say "One question, answerable in a sentence",
   * and it fused them. Live 2026-09-21: "What do you want to spend per day, and what are
   * you after: more signups, more trial starts, or more people booking a demo?" — two
   * separate decisions in one sentence, with a list inside the second half, which the
   * owner has to take apart before they can answer either.
   */
  it("splits the asks onto their own bold lines and counts them", () => {
    const both = renderCampaignTail({ phase: PHASES.INTAKE, productTitle: "Blot", productType: "subscription", intake: {} });
    expect(both).toContain("ONE ASK PER LINE, IN BOLD");
    expect(both).toContain('never two of them joined by "and"');
    expect(both).toContain("You are asking for 2 things, so that is 2 bold lines");

    // One thing missing is one line, not a shape instruction it has to work out.
    const goalOnly = renderCampaignTail({ phase: PHASES.INTAKE, productTitle: "Blot", productType: "subscription", intake: { daily_budget_cents: 5000, currency: "USD" } });
    expect(goalOnly).toContain("There is one thing to ask for, so there is one bold line");
  });

  // The product it reads as belongs under the goal question, which is what it qualifies —
  // folded into the budget question it is what glued the two together.
  it("puts what they sell under the goal question, not in with the budget", () => {
    const tail = renderCampaignTail({ phase: PHASES.INTAKE, productTitle: "Blot", productType: "subscription", intake: {} });
    expect(tail).toContain("The goal is its own line.");
    expect(tail).toContain("not folded into the budget one");
    expect(tail).toContain("signups, free trials, demo requests");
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
    // Dogfood 2026-10-29: the Connect Meta question is printed in code, so the brief never asks for it.
    expect(tail).not.toContain("[Connect Meta](/panel/integrations)");
    expect(tail).toContain("its question prints under your message on its own");
    expect(tail).not.toContain("[Add your voice](/panel/brandkit?tab=voice)");
    expect(tail).not.toContain("- Profit margin:");
    expect(tail).toContain("Could not see: the landing page would not load.");
    expect(tail).toContain("thumbnail url: https://x/a1.png");
    expect(tail).toContain("Just fixed: Which ad account.");
    // Blot writes only the opening; the question, its button and Continue are added in code.
    expect(tail).toContain("Write one or two sentences of opening and nothing else");
    expect(tail.slice(tail.indexOf("[THIS STEP: gaps]"))).not.toMatch(/angles|hooks/i);
    expect(tail).not.toMatch(/say done/i);
  });

  /**
   * ⚠️ THE REASONING EARNS THE QUESTION, IT DOES NOT REPLACE IT. Live 2026-09-21, the
   * whole of a gaps message: four paragraphs of good arithmetic — a $94 lead against a
   * $59/month subscription, a $940 CAC at a 10% close rate against $235 at 40% — and not
   * one question mark in it. Both asks were folded into the ends of sentences ("Without
   * knowing roughly how long subscribers stick around..."), so the owner had to work out
   * for themselves what they were supposed to type back.
   */
  describe("the owner can see what is being asked", () => {
    const asks = (gaps) => renderCampaignTail({ phase: PHASES.GAPS, research: { ...research, gaps }, productTitle: "Blot" });
    const TYPED = [
      { id: "customer_lifetime", label: "How long a subscriber stays", why: "a subscriber keeps paying", fix: { kind: "ask" } },
      { id: "lead_value", label: "How many leads become paying customers", why: "a lead is not a sale", fix: { kind: "ask" } },
    ];

    it("puts the ask on its own line in bold and leaves the reasoning plain", () => {
      const tail = asks(TYPED);
      expect(tail).toContain("make THE ASKS the part that stands out");
      expect(tail).toContain("the ask on its own line in bold");
      expect(tail).toContain("ending in a question mark");
      expect(tail).toContain("NOTHING ELSE IS BOLD");
    });

    /**
     * The question has to come from what this business is. A sample question in the
     * brief gets lifted word for word — the scar is a worked example in the ads brief
     * ("nobody is minding the store") arriving in the next dogfood as an angle.
     */
    it("hands Blot no question to copy", () => {
      const tail = asks(TYPED);
      expect(tail).toContain("written from what THIS business is");
      expect(tail).not.toMatch(/How long does a subscriber/i);
      expect(tail).not.toMatch(/about six months|one in five/i);
    });

    it("says a rough answer is enough, where there is something to type", () => {
      expect(asks(TYPED)).toContain("a rough answer is enough");
    });

    /**
     * ⚠️ NOT WHEN THE ANSWER IS A BUTTON. "Roughly is fine" against a step whose entire
     * answer is opening the integrations panel reads as Blot not knowing what it asked.
     */
    it("says nothing about rough answers when every ask is a button or a picker", () => {
      const tail = asks([research.gaps[0]]);
      expect(renderPanelGapAsks({ ...research, gaps: [research.gaps[0]] })).toContain("[Connect Meta](/panel/integrations)");
      expect(tail).not.toContain("a rough answer is enough");
    });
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
   * ⚠️ THE HOOK, THE ANGLE AND THE PICTURE ARE THE OWNER'S CHOICES. The build writes the
   * copy around them and nothing else of the ad, so what they picked is what runs.
   */
  it("writes only the copy for the concepts they chose", () => {
    const tail = renderCampaignTail({ phase: PHASES.BUILD, research: { ...research, gaps: [] }, ...settled });
    expect(tail).toContain("[CONCEPTS]");
    expect(tail).toContain('hook: "Your ads shouldn\'t need you"');
    expect(tail).toContain('made to their description: "a laptop closing"');
    expect(tail).toContain("write only its copy under its concept_id");
    expect(tail.indexOf("[CONCEPTS]")).toBeLessThan(tail.indexOf("[THIS STEP: build]"));
  });

  /**
   * ⚠️ ONE PICTURE, THREE DIFFERENT ADS — run untouched, rebuilt around their product, or
   * the idea borrowed. Before this step the only way Blot knew which was meant was the
   * message the image happened to arrive with. It costs a round trip, on a flow cut from
   * eight steps to five three days earlier, so it asks ONE short question and never twice.
   */
  /**
   * ⚠️ NOTHING HAS BEEN RESEARCHED YET, SO THERE IS NOTHING TO QUOTE. Live 2026-09-21,
   * while the intake step was looping on an unreadable answer: Blot filled three turns
   * with a cost per lead, a break-even and a projected signup count for a campaign it had
   * not researched. Every figure was invented, and they read as findings because they were
   * stated like findings.
   */
  describe("the intake step", () => {
    const opening = { phase: PHASES.INTAKE, productTitle: "Blot", intake: {} };

    it("quotes no figures at all, because it has none", () => {
      const tail = renderCampaignTail(opening);
      expect(tail).toContain("QUOTE NO FIGURES");
      expect(tail).toContain("no cost per result, no break-even, no benchmark and no projection");
    });

    // A step gated on a read can loop; saying so is what bounds it. Asking the same open
    // question twice is what an owner reads as Blot not listening.
    it("names an answer it could not read instead of asking again", () => {
      expect(renderCampaignTail(opening)).not.toContain("did not come through");
      const missed = renderCampaignTail({ ...opening, intakeUnread: true });
      expect(missed).toContain("THEIR ANSWER DID NOT COME THROUGH");
      expect(missed).toContain("ask ONE closed question");
      // And it must end, rather than asking a third time.
      expect(missed).toContain("pick the most likely one, say which you picked");
    });
  });

  describe("the creative steps", () => {
    const withKit = { ...research, sections: { ...research.sections,
      brand: {
        found: true,
        buyer: { who: "founders running their own ads" },
        business: { name: "Blot", description: "An AI agent that runs Meta ads.", value_props: ["Agency-level recommendations at 10x the speed"] },
      },
    } };

    /**
     * ⚠️ THE ANGLE STEP GOT NO RESEARCH AT ALL until 2026-09-28: its scope entry existed and
     * nothing read it, so the angles were written from the brand kit alone and came back the
     * same every time. The research is the context the ideas come from.
     */
    it("hands the angle and picture steps the research", () => {
      for (const phase of [PHASES.ANGLE_PICK, PHASES.IMAGES]) {
        expect(renderCampaignTail({ phase, research: withKit }), phase).toContain("An AI agent that runs Meta ads.");
      }
    });

    /**
     * ⚠️ THE REAL FIX IS THAT IT CANNOT SEE THEM. Telling a model not to mention a pricing
     * table sitting in its own context is one instruction against every other one. The
     * daily figure survives only in the sentence saying how many ads it funds.
     */
    it("is not handed the costs, the account or the page's own problems", () => {
      const full = { ...research, sections: { ...research.sections,
        account: { meta: { connected: true } },
        page: { read: true, url: "https://blot.dev", summary: "A subscription for ads", speed: "slow: 3.8s to show the main content on a phone", findings: [{ issue: "Slow on phones", fix: "Trim scripts" }], site_copy: [{ url: "https://blot.dev", text: "Ads that run themselves" }] },
      } };
      const tail = renderCampaignTail({ phase: PHASES.ANGLE_PICK, research: full });
      expect(tail).not.toContain("PRICING");
      expect(tail).not.toContain("META ACCOUNT");
      expect(tail).not.toContain("3.8s");
      expect(tail).not.toContain("Slow on phones");
      // Only in a sentence saying how many ads it pays for: the research block's, and the count
      // the angle step opens on so the owner knows how many to pick (owner call 2026-10-28).
      const budgetLines = tail.split("\n").filter((l) => l.includes("$300"));
      expect(budgetLines.length).toBeGreaterThan(0);
      for (const line of budgetLines) expect(line).toMatch(/realistically funds|supports \d+ ads?/);
      // The audit's summary is its verdict in prose, so it stays with the build too.
      expect(tail).not.toContain("A subscription for ads");
      expect(tail).toContain("Ads that run themselves");
    });

    it("hands the build everything the creative steps were spared", () => {
      const full = { ...research, sections: { ...research.sections,
        account: { meta: { connected: true } },
        page: { read: true, url: "https://blot.dev", speed: "slow: 3.8s to show the main content on a phone", findings: [{ issue: "Slow on phones", fix: "Trim scripts" }] },
      } };
      const tail = renderCampaignTail({ phase: PHASES.BUILD, research: full, ...settled });
      expect(tail).toContain("PRICING");
      expect(tail).toContain("META ACCOUNT");
      expect(tail).toContain("Slow on phones");
    });

    /**
     * ⚠️ CONTEXT, NOT A CHECKLIST. Owner call 2026-09-28: the angles came back the same, in
     * the same order, because the step was handed a motivation menu to work down. The
     * motivation is a tag on each option now, never a list to pick from.
     */
    it("hands the angle step no menu of motivations", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLE_PICK, research });
      expect(tail).not.toContain("objection: Corrects a belief");
      expect(tail).not.toContain("EACH ANGLE ATTACKS A DIFFERENT BUYER MOTIVATION");
      expect(tail).toMatch(/\[RESEARCH\] is everything you know about this business/);
    });

    // How the past angles did is evidence, with no instruction attached to it.
    it("sees which angles this product already won and lost on, without their costs", () => {
      const withHistory = { ...research, sections: { ...research.sections, history: {
        campaign_count: 2, last_run_date: "2026-08-01",
        economics: { cpa_cents: { low: 3000, mid: 4000, high: 5000 } },
        creative: { proven: [{ angle: "Hands off", won_campaigns: 2, confidence: "high" }], meta_favored: [], weak: [{ angle: "Cheapest option", lost_campaigns: 1 }] },
      } } };
      const tail = renderCampaignTail({ phase: PHASES.ANGLE_PICK, research: withHistory });
      expect(tail).toContain("HOW THIS PRODUCT'S PAST ANGLES PERFORMED");
      expect(tail).toContain("Hands off");
      expect(tail).toContain("Cheapest option");
      expect(tail).not.toContain("$40");
    });

    /**
     * ⚠️ MEMORY ACROSS CAMPAIGNS, NEVER ACROSS CHATS. Owner call 2026-09-28: what earlier
     * campaigns for this product ran is context for new ideas; a chat that built nothing is not.
     */
    it("shows the angles each earlier campaign for this product ran", () => {
      const withPast = { ...research, sections: { ...research.sections, past_campaigns: [{ built_on: "2026-08-01", status: "active", angles: [{ angle: "Hands off", hook: "Close the laptop" }] }] } };
      const tail = renderCampaignTail({ phase: PHASES.ANGLE_PICK, research: withPast });
      expect(tail).toContain("CAMPAIGNS BLOT HAS BUILT FOR THIS PRODUCT BEFORE");
      expect(tail).toContain("Close the laptop");
    });

    it("says how many ads the budget can actually read, and withholds the table behind it", () => {
      const priced = { ...research, intake: { ...research.intake, daily_budget_cents: 5000, goal: "free signups" }, sections: { ...research.sections,
        economics: { priced: true, leads_likely: true, options: [{ priced: true, objective: "LEADS", result_noun: "lead", projected: { cents: 9400 }, projected_cost_display: "$94", learning_floor_display: "$470", what_this_budget_can_learn: "brings in about 3.7 leads a week" }] },
      } };
      const tail = renderCampaignTail({ phase: PHASES.ANGLE_PICK, research: priced });
      expect(tail).toContain("WHAT THIS BUDGET CAN TEST");
      expect(tail).toContain("$50 a day realistically funds about 2 ads");
      expect(tail).not.toContain("PRICING");
      expect(tail).not.toContain("3.7 leads a week");
    });

    it("renders no ceiling when no budget has been given", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLE_PICK, research: { ...research, intake: { goal: "more sales" } } });
      expect(tail).not.toContain("realistically funds");
    });

    /**
     * ⚠️ THE KIT'S CONCLUSIONS STAY OUT OF THE STEPS THAT WRITE THE ARGUMENTS. Across twelve
     * real runs the pain points became the angles in 12 of 12. Those were retired from the kit
     * (2026-09-29); the value props are the conclusion left, and what they were drawn FROM stays.
     */
    it("keeps the kit's conclusions out of the steps that write the arguments", () => {
      for (const phase of [PHASES.ANGLE_PICK]) {
        const tail = renderCampaignTail({ phase, research: withKit });
        expect(tail, phase).not.toContain("Agency-level recommendations at 10x the speed");
        expect(tail, phase).toContain("founders running their own ads");
      }
      const build = renderCampaignTail({ phase: PHASES.BUILD, research: withKit, ...settled });
      expect(build).toContain("Agency-level recommendations at 10x the speed");
    });

    // The buyer is the owner's own answer; everything else in the kit is evidence.
    it("holds the buyer as the owner's answer", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLE_PICK, research: withKit });
      expect(tail).toContain("WHO THE BUYER IS is the owner's own answer and stands");
    });

    it("tells the picture step what is still open, by number", () => {
      const open = { ...ANSWERED_IMAGES, choices: [] };
      const tail = renderCampaignTail({ phase: PHASES.IMAGES, research, concepts: CHOSEN_CONCEPTS, images: open });
      expect(tail).toMatch(/Ad 1, [^\n]+: not answered yet/);
      // Owner call 2026-10-28: the pictures can be talked through, one suggestion per ad.
      expect(tail).toContain("WHEN THEY WANT TO TALK THEM THROUGH");
    });

    // The build writes the copy the owner never saw, so it carries what a cold reader needs.
    it("holds the build's copy to what a stranger needs", () => {
      const tail = renderCampaignTail({ phase: PHASES.BUILD, research: { ...research, gaps: [] }, ...settled });
      expect(tail).toContain("names the product");
      expect(tail).toContain("The headline names the thing itself");
      expect(tail).toContain("within 125 characters");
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
    expect(tail).toContain("What to fix before launch");
    expect(tail).toContain("marked unfinished until a link is entered in their Destination");
    /**
     * ⚠️ THE PLAN PAGE IS GONE, SO THIS MESSAGE IS THE PLAN. The handoff used to open by
     * telling the model the page beside them showed the plan in full, and to say nothing the
     * page already said. With that page deleted the same instruction would send the owner to
     * read something that no longer exists.
     */
    expect(tail).toContain("THERE IS NO PLAN PAGE ANY MORE, SO THIS MESSAGE IS THE PLAN");
    expect(tail).not.toContain("do NOT restate the strategy");
    // The analysis held back from the questions and the angles still has to land somewhere.
    expect(tail).toContain("the page read, the budget maths");
    /**
     * ⚠️ AND IT HAS TO LAND SHORT. Carrying everything is what made the handoff a wall: the
     * shape is the half that keeps getting lost, so the bound is asserted, not just asked for.
     */
    expect(tail).toContain("ONE LINE PER BULLET");
    expect(tail).toContain("never more than eight bullets");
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

/**
 * The review step, which had no brief at all until 2026-09-23 — so the turn an owner came back
 * with the number the plan is priced on carried no instruction about the plan at all.
 */
describe("the review step", () => {
  const review = (ctx) => renderPhaseBrief(PHASES.REVIEW, ctx);

  it("names what moved, in the owner's own figures, and requires the arithmetic", () => {
    const brief = review({ moved: [{ field: "close_rate_pct", from: 10, to: 33, moves: "what a result can cost and still pay for itself" }] });
    expect(brief).toContain("[THIS STEP: review]");
    expect(brief).toContain("close rate pct 10 → 33");
    expect(brief).toContain("what a result can cost and still pay for itself");
    expect(brief).toMatch(/edit_plan with action propose/);
    // Their own product economics are theirs to agree to before anything writes them.
    expect(brief).toMatch(/save_fact with action product[\s\S]*separate yes/);
  });

  it("says a value nobody had stated before is new rather than a change from nothing", () => {
    expect(review({ moved: [{ field: "close_rate_pct", from: null, to: 25, moves: "x" }] }))
      .toContain("close rate pct unstated → 25");
  });

  /**
   * ⚠️ THE FAILURE MODE OF A RULE LIKE THIS IS A PLAN THAT CHURNS ON EVERY MESSAGE. A question
   * about the draft must not open a review nobody asked for.
   */
  /**
   * ⚠️ PRE-LAUNCH THE GOAL IS STILL NEGOTIABLE AND POST-LAUNCH IT IS NOT. Nothing has spent, so a
   * goal set on worse evidence than the owner has just supplied should be re-set — but by them,
   * not quietly by Blot, because re-sizing everything under it is a re-plan.
   */
  it("says when the owner's evidence beats the goal's own basis, and puts the new goal to them as a card", () => {
    const brief = review({ moved: [{ field: "stated_cost_per_result_cents", from: null, to: 8000, moves: "the evidence the goal cost rests on" }] });
    expect(brief).toMatch(/BETTER evidence about what a result actually costs/);
    expect(brief).toMatch(/call edit_plan with action goal with that figure/);
    expect(brief).toMatch(/the goal moves only if they approve it/);
  });

  /**
   * ⚠️ THE STALE-NUMBER TRAP. The commitment's break-even was computed at build on the very inputs
   * an owner comes back to correct, so a brief that said "use the figures from that block" had Blot
   * doing the pay-for-itself arithmetic against the number they had just replaced.
   */
  it("forbids quoting the build-time break-even once an input behind it moved", () => {
    const brief = review({ moved: [{ field: "close_rate_pct", from: 10, to: 33, moves: "what a result can cost and still pay for itself" }] });
    expect(brief).toMatch(/BREAK-EVEN IN THAT BLOCK IS NOW HISTORY AND YOU MAY NOT QUOTE IT/);
    expect(brief).toMatch(/budget with action assess gives break-even per SALE/);
    // Both halves shown, so the owner can check the multiplication rather than trust it.
    expect(brief).toMatch(/show both halves/);
  });

  /**
   * ⚠️ THE LEVERS RIDE ON EVERY REVIEW TURN. "switch it to sales" states no fact and claims no fix,
   * so it lands on the quiet brief — which without this knew nothing about what it may change.
   */
  it("carries what can be changed even on a turn that told it nothing", () => {
    const quiet = review({});
    expect(quiet).toMatch(/WHAT YOU CAN CHANGE HERE/);
    expect(quiet).toMatch(/edit_plan with action propose/);
    expect(quiet).toMatch(/edit_plan with action goal/);
  });

  /**
   * ⚠️ THE HOLD HALF IS THE LOAD-BEARING HALF (owner call 2026-09-25). A model handed levers and a
   * fact will pull a lever; the common right answer is that the campaign is unchanged.
   */
  it("says plainly that most new information changes nothing about the campaign", () => {
    const brief = review({ moved: [{ field: "close_rate_pct", from: 10, to: 33, moves: "x" }] });
    expect(brief).toMatch(/MOST NEW INFORMATION CHANGES NOTHING ABOUT THE CAMPAIGN/);
    // A close rate moves where the goal must sit to pay, put to them as a card; never the structure.
    expect(brief).toMatch(/put the re-derived goal to them with edit_plan with action goal \(reprice\)/);
    expect(brief).toMatch(/It does not move the budget, the targeting or the ads/);
    expect(brief).toMatch(/does not make a result cheaper/);
    // The ads they approved are theirs.
    expect(brief).toMatch(/you do not rewrite an ad they agreed to/);
  });

  it("puts the owner's instruction above Blot's own read", () => {
    expect(review({})).toMatch(/THEIR INSTRUCTION OUTRANKS YOUR READ/);
  });

  // ⚠️ The goal is not the objective and not target_cpa. Only cost evidence reaches it.
  it("scopes edit_plan with action goal to a different goal or evidence about what a result costs, approved on a card", () => {
    const brief = review({});
    expect(brief).toMatch(/when they ask for a different goal or give evidence about what a result actually COSTS/);
    expect(brief).toMatch(/nothing changes until they approve it/);
  });

  // ⚠️ The card IS the ask: an owner's approval is the click, so Blot never has to judge a spoken yes.
  it("never tells the owner the goal is locked in", () => {
    const brief = review({ moved: [{ field: "stated_cost_per_result_cents", from: null, to: 9500, moves: "the evidence the goal cost rests on" }] });
    expect(brief).toMatch(/Never tell them the goal is locked in/);
  });

  it("keeps out of the way on a turn that told it nothing", () => {
    const brief = review({});
    expect(brief).toContain("Answer what they actually asked");
    expect(brief).not.toContain("WHAT THEY GAVE YOU");
  });

  /**
   * ⚠️ THE WIRING IS THE LOAD-BEARING PART. The review step reads the owner's words in
   * advanceCampaignFlow and the brief is what turns that into instruction — a tail that dropped
   * `moved` on the floor would leave Blot told to review something it was never handed.
   */
  it("carries what the flow step read all the way into the tail", () => {
    const tail = renderCampaignTail({
      phase: PHASES.REVIEW,
      moved: [{ field: "close_rate_pct", from: 10, to: 33, moves: "what a result can cost and still pay for itself" }],
      claimedAFix: true,
    });
    expect(tail).toContain("[THIS STEP: review]");
    expect(tail).toContain("close rate pct 10 → 33");
    expect(tail).toMatch(/read it rather than taking the claim/);
    // Nothing else belongs on a review turn: the research and ads blocks are earlier steps'.
    expect(tail).not.toContain("[RESEARCH]");
    expect(tail).not.toContain("[ADS]");
  });

  it("makes Blot check a fix rather than take the claim, and carries no number to move", () => {
    const brief = review({ claimedAFix: true });
    expect(brief).toMatch(/read it rather than taking the claim/);
    expect(brief).toContain("WHAT THEY GAVE YOU");
  });
});

describe("one question at a time after a disagreement", () => {
  it("holds the step's own question when the opening raised a disagreement, and says so last", async () => {
    const { renderPhaseBrief } = await import("../phaseBrief");
    const first = renderPhaseBrief("gaps", { firstFlowTurn: true, research: { sections: {}, gaps: [] } });
    expect(first.trim().endsWith("ask this step's own question on your next turn, after they answer.")).toBe(true);
    expect(first).toContain("it is the only question this turn");
    const later = renderPhaseBrief("gaps", { firstFlowTurn: false, research: { sections: {}, gaps: [] } });
    expect(later).not.toContain("THIS TURN'S ONLY QUESTION");
  });
});
