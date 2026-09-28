import { describe, it, expect } from "vitest";
import { factLines, withMoney } from "../factLines";
import { renderCampaignTail } from "../renderCampaignTail";
import { renderResearchBlock } from "../renderResearchBlock";
import { renderPhaseBrief } from "../phaseBrief";
import { PHASES } from "../../phase";
import { NO_CREATIVES_TEXT, SKIP_CREATIVES_TEXT } from "../../creatives/creativesRecord";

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
    for (const phase of [PHASES.OFFER, PHASES.GAPS, PHASES.ASSETS]) {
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

  // Every later turn of the flow is mid-conversation, and an opening printed twice is
  // worse than one printed never.
  it("opens once and never again", () => {
    expect(opens(PHASES.OFFER, { firstFlowTurn: false })).not.toContain("[OPENING]");
    expect(opens(PHASES.ASSETS, { firstFlowTurn: false })).not.toContain("[OPENING]");
  });

  /**
   * ⚠️ EVERY LATER STEP SAYS IT HEARD THE LAST ANSWER. Live 2026-09-28 "No offer running" was
   * followed by "Two numbers would sharpen the plan before I build it." — nothing to show the
   * answer landed. The first turn has [OPENING] instead, so never both.
   */
  it("acknowledges the last answer on every later step, and never alongside the opening", () => {
    for (const phase of [PHASES.PRODUCT, PHASES.OFFER, PHASES.GAPS, PHASES.ASSETS]) {
      expect(opens(phase, { firstFlowTurn: false }), phase).toContain("[THEIR LAST ANSWER]");
    }
    expect(opens(PHASES.OFFER)).not.toContain("[THEIR LAST ANSWER]");
    expect(opens(PHASES.OFFER, { firstFlowTurn: false })).toContain('no stock opener like "Got it"');
    // Assembled messages discard reply text, so the line would ask for words nobody reads.
    expect(opens(PHASES.ANGLE_PICK, { firstFlowTurn: false })).not.toContain("[THEIR LAST ANSWER]");
  });

  // "It sharpens the plan" names no use for the number. The asks say what each answer decides.
  it("makes the gaps and product asks say what each answer is for", () => {
    const gaps = opens(PHASES.GAPS, { firstFlowTurn: false });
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
  const tail = () => renderCampaignTail({ phase: PHASES.OFFER, research, productTitle: "Blot" });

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

  it("still asks its one question", () => {
    expect(tail()).toMatch(/Ask ONE question: is there an OFFER/);
    expect(tail()).toContain("the only thing you put to them this turn");
    expect(tail()).toContain("This turn asks about the offer and nothing else");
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

  it("says what counts as an offer and what it changes for them", () => {
    const out = tail();
    expect(out).toContain("costs them margin");
    expect(out).toMatch(/why you are asking/i);
    expect(out).toContain("do not quote a figure");
  });

  /**
   * ⚠️ A NAMED PROHIBITION SUMMONS THE THING. The rule is right and it is the owner's own:
   * a free trial is how the business already converts, so calling it an offer proposes
   * nothing. Written as an unconditional warning, the model obeyed it unprompted — live
   * 2026-09-23 the very first words of a campaign were a rebuttal of a free trial the owner
   * had never mentioned, because their page happened to advertise one.
   */
  it("holds the free-trial rule until the owner names one", () => {
    const out = tail();
    expect(out).toContain("If THEY name a free trial");
    expect(out).toContain("Until they name one, do not raise it");
    expect(out).toContain("A trial advertised on their page is not them naming one");
  });

  /**
   * ⚠️ THE TAB SAYS THE ANSWER, NOT "SKIP". Every way out in this flow began "Continue
   * without", so the answer most campaigns give was dressed as walking past the question.
   */
  it("offers the answer as an answer", () => {
    expect(tail()).toContain("[No offer running](/action/say?text=No%20offer%20running)");
    expect(tail()).not.toContain("Continue without an offer");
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
      expect(tail).toContain("[Connect Meta](/panel/integrations)");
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
   * ⚠️ THE ADS ARE THE OWNER'S WORDS. They read and agreed them one step earlier, so the
   * strategy has to carry them through unchanged — a rewrite here ships an ad nobody saw.
   */
  it("carries the agreed ads into the strategy rather than writing new ones", () => {
    const tail = renderCampaignTail({ phase: PHASES.BUILD, research: { ...research, gaps: [] }, angles: AGREED_ANGLES });
    expect(tail).toContain("[ADS]");
    expect(tail).toContain("propose_strategy adds it from the record, so do not write the ads into the call");
    expect(tail.indexOf("[ADS]")).toBeLessThan(tail.indexOf("[THIS STEP: build]"));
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

  describe("the assets step", () => {
    const withImage = [{ asset_id: "a1", url: "https://x/a1.png" }];

    it("asks what each shared image is for, in the owner's words not the code's", () => {
      const tail = renderCampaignTail({ phase: PHASES.ASSETS, research, sharedImages: withImage });
      expect(tail).toContain("[THIS STEP: assets]");
      expect(tail).toContain("**Run it as it is**");
      expect(tail).toContain("**Copy it exactly for your product**");
      expect(tail).toContain("**Use it as a reference**");
      // The internal keys are what the build reads and must never reach the owner.
      expect(tail).not.toContain("run_as_is");
      expect(tail).not.toContain("remake_for_product");
      expect(tail).not.toContain("owner_reference");
    });

    /**
     * ⚠️ ASK DIRECTLY. Live 2026-09-21, the whole of a message on this step: "A finished
     * Blot ad with headline copy and the approve/deny UI. Three options: run it as it is,
     * use the same layout with fresh copy and a different angle, or just take the idea
     * and build something new from scratch." It names what they are looking at and what
     * is possible, and never once asks them anything.
     */
    it("puts the question to them, rather than describing what is possible", () => {
      const tail = renderCampaignTail({ phase: PHASES.ASSETS, research, sharedImages: withImage });
      expect(tail).toContain("**How do you want me to use this one?**");
      expect(tail).toContain("ASK, DO NOT DESCRIBE");
    });

    /**
     * ⚠️ "IT" NEEDS SOMETHING TO POINT AT. Beside an image on screen, "run it as it is"
     * is exact — the owner can see what "it" is. Put to someone who has shared NOTHING,
     * the same words name no object at all. Live 2026-09-21, the middle of that message:
     * "Run it as it is. Rebuild it for your product. Take the idea." — three instructions
     * about a picture that does not exist yet, which never says what would count as an
     * answer. Owner call: name what they would be handing over, and who made it.
     */
    it("names what they would hand over when there is no picture to point at", () => {
      const tail = renderCampaignTail({ phase: PHASES.ASSETS, research });
      expect(tail).toContain("**Use an ad you created**");
      expect(tail).toContain("**Copy a competitor's ad exactly**");
      expect(tail).toContain("**A reference ad for me to work from**");
      // Pointing words with nothing to point at.
      expect(tail).not.toContain("**Run it as it is**");
    });

    /**
     * Only the lead-in changes between the two questions. What each one DOES is one
     * string in one table, in CREATIVE_USES order — two lists of three that have to line
     * up are one list waiting to be wrong, and this one fails silently: the owner agrees
     * to the second thing and the build makes the third.
     */
    it("means the same three things in both, in the same order", () => {
      const MEANS = [
        "it goes out as its own ad, exactly as you see it",
        "same layout, same structure, rebuilt with your product",
        "something new that borrows what makes it work",
      ];
      for (const sharedImages of [withImage, []]) {
        const tail = renderCampaignTail({ phase: PHASES.ASSETS, research, sharedImages });
        const at = MEANS.map((m) => tail.indexOf(m));
        expect(at.every((i) => i > -1), `all three present (shared: ${sharedImages.length})`).toBe(true);
        expect(at, "in CREATIVE_USES order").toEqual([...at].sort((a, b) => a - b));
      }
    });

    /**
     * ⚠️ IT ASKED WHAT THEY HAVE AND NEVER WHAT THEY WANT, and that left the strongest
     * channel in the creative path unused. `picture_direction` carries the owner's words
     * verbatim into the art director's [THE USER ASKED FOR THIS — NON-NEGOTIABLE] block,
     * which outranks the register, the craft floor and the composition rule.
     *
     * Owner, 2026-09-24, having tested it by hand: "on the right, generate an ad for a
     * coffee bean for me, on the left say 123" produced exactly that. "It's just blot
     * doesn't come up with these on its own." It was never asked for.
     */
    it("also asks what they want the picture to show", () => {
      for (const sharedImages of [withImage, []]) {
        const tail = renderCampaignTail({ phase: PHASES.ASSETS, research, sharedImages });
        expect(tail, `shared: ${sharedImages.length}`).toContain("anything they want the picture itself to show");
      }
    });

    /**
     * ⚠️ THEIR WORDS BIND, AND THEY HAVE TO BE TOLD SO. An owner who thinks this is a
     * preference answers vaguely or skips it; one who knows it is followed exactly spends
     * a sentence on it. The same line has to make "nothing in mind" a real answer, or the
     * question reads as a requirement and gets a made-up answer.
     */
    /**
     * ⚠ IT INVITES A DESCRIPTION, NOT JUST A FILE. The first wording asked what they wanted
     * the picture to show without saying they could simply describe one, so it read as a
     * follow-up to the images question above it. Owner, 2026-09-25: ask "more specifically
     * like: if you have an image in mind, you can describe it to me as well".
     */
    it("tells them they can describe an image they have in mind", () => {
      const tail = renderCampaignTail({ phase: PHASES.ASSETS, research });
      expect(tail).toContain("if they have an image in mind they can just describe it");
    });

    it("says their words are followed exactly, and that no answer is a real answer", () => {
      const tail = renderCampaignTail({ phase: PHASES.ASSETS, research });
      expect(tail).toContain("followed exactly");
      expect(tail).toContain("nothing in mind is a real answer");
    });

    /**
     * ⚠️⚠️ NO EXAMPLE SHOT, AND THIS IS THE LOAD-BEARING HALF. An example is a picture
     * Blot described; an owner answering "yes, that one" turns Blot's idea into their own
     * words and the quote gate in checkAngles waves it through. That is precisely the bug
     * `propose_ad_scenes` was deleted for — agreement collected for an ad nobody made.
     *
     * Asking is safe because the answer is THEIRS. Illustrating is not.
     */
    it("offers no example picture, so the answer stays the owner's own", () => {
      const tail = renderCampaignTail({ phase: PHASES.ASSETS, research });
      expect(tail).toContain("Offer no example of a picture");
      expect(tail).toMatch(/agreeing to it is agreeing to nothing/);
    });

    /**
     * The step's own doctrine, unchanged: a list of what is possible is not a question.
     * A second question must not turn the message into a menu, so it is bold and on its
     * own line like the first, and the step still writes no angles, hooks or copy.
     */
    it("keeps the second question a question, and the step still writes no copy", () => {
      const tail = renderCampaignTail({ phase: PHASES.ASSETS, research });
      expect(tail).toContain("ASK, DO NOT DESCRIBE");
      expect(tail).toMatch(/in bold and on its own line/);
      expect(tail).toContain("Do not write angles, hooks or copy in this message");
    });

    // A clip cannot be remade by any image model, so offering it promises an ad that
    // cannot exist — the owner finds out when it arrives unchanged.
    it("offers a video only as it is", () => {
      const tail = renderCampaignTail({ phase: PHASES.ASSETS, research, sharedImages: withImage });
      expect(tail).toContain("a clip can only run as it is");
    });

    /**
     * Nothing shared is the common case and still gets asked, once. "No" used to be an
     * answer they had to type; it is a button now, and the button settles the step
     * without a model read — see saidNoCreatives.
     */
    it("asks once when they have shared nothing, and hands them the answer as a button", () => {
      const tail = renderCampaignTail({ phase: PHASES.ASSETS, research });
      expect(tail).toContain("**Do you have any ad images you'd like me to use?**");
      expect(tail).toContain(`(/action/say?text=${encodeURIComponent(NO_CREATIVES_TEXT)})`);
      expect(tail).not.toContain('"no" is a complete answer');
    });

    it("hands the same way out to someone who shared images they do not want used", () => {
      const tail = renderCampaignTail({ phase: PHASES.ASSETS, research, sharedImages: withImage });
      expect(tail).toContain(`(/action/say?text=${encodeURIComponent(SKIP_CREATIVES_TEXT)})`);
      // Their own transcript must not end up holding a sentence they did not say.
      expect(tail).not.toContain(NO_CREATIVES_TEXT);
    });

    /**
     * ⚠️ AD IMAGES, NOT PHOTOS. Owner call 2026-09-21. What is being asked for is the
     * thing that runs in the ad, whoever made it; "photo" makes it sound like a snapshot
     * of the product, which is a different and much smaller question.
     */
    it("asks for ad images, never photos", () => {
      for (const sharedImages of [withImage, []]) {
        const tail = renderCampaignTail({ phase: PHASES.ASSETS, research, sharedImages });
        const step = tail.slice(tail.indexOf("[THIS STEP: assets]"));
        expect(step, "photo").not.toMatch(/product photo|a photo/i);
      }
    });

    /**
     * ⚠️ THIS TURN CANNOT WRITE THE ADS, so it must not say it is about to. The answer is
     * read off their reply before the NEXT turn's prompt exists, which is what lets that
     * turn write the ads with the full angles brief and tool. Live 2026-09-21, while this
     * step closed through a tool instead: the owner answered "run as is" and got back
     * "Writing those now." followed by nothing at all.
     */
    it("asks and stops, with nothing to call and no promise it cannot keep", () => {
      const tail = renderCampaignTail({ phase: PHASES.ASSETS, research, sharedImages: withImage });
      expect(tail).toContain("ASK, THEN STOP");
      expect(tail).toContain("never say you are writing the ads now, because this turn cannot");
      // The tool it used to call is gone; nothing should invite one.
      expect(tail).not.toContain("save_creative_choices");
    });

    /**
     * ⚠️ "REBUILD IT" IS THE IDEA AND THE LAYOUT, NEVER THE BRAND. On a competitor's ad
     * that means the structure carrying THEIR product and logo. Another company's name or
     * claims surviving into the picture is not a rebuild, it is that company's ad with a
     * different caption.
     */
    it("says what rebuilding someone else's ad does and does not carry over", () => {
      const tail = renderCampaignTail({ phase: PHASES.ASSETS, research, sharedImages: withImage });
      expect(tail).toContain("NEVER THE BRAND");
      expect(tail).toContain("their ad with a different caption");
    });

    // It is one question. Writing the ads in the same breath is the step not happening.
    it("writes no ads in this message", () => {
      const tail = renderCampaignTail({ phase: PHASES.ASSETS, research, sharedImages: withImage });
      expect(tail).toContain("Do not write angles, hooks or copy in this message");
    });
  });

  describe("the ads step", () => {
    it("writes the set, and does not lay the message out itself", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research, sharedImages: [{ asset_id: "a1", url: "https://x/a1.png" }] });
      expect(tail).toContain("[THIS STEP: angles]");
      expect(tail).toContain("Call propose_ad_angles with the whole set");
      // Nothing is planned yet, so nothing here may price or build.
      expect(tail).not.toContain("propose_strategy");
      expect(tail).not.toContain("build_campaign");
    });

    /**
     * ⚠️ THE LAYOUT LEFT THIS BRIEF AND BECAME CODE (renderAdsDocument), because an
     * instruction is followed as far as the model feels like it. Live 2026-09-21: the
     * brief asked for angle sections, the copy verbatim and the image prompt in full, and
     * the message came back as flat prose with different copy and no prompt at all. What
     * the owner reads is now assembled from the record; these assert the brief no longer
     * pretends otherwise, so nobody re-adds a second, drifting spec for the same message.
     */
    it("tells Blot the message is assembled from the record, not written", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research });
      expect(tail).toContain("YOU DO NOT WRITE THE MESSAGE THE OWNER READS");
      expect(tail).toContain("EVERYTHING ELSE YOU TYPE ON THIS TURN IS DISCARDED");
      // The one piece of prose it still writes, and it is a recorded field.
      expect(tail).toContain("`opening`, in the tool call");
    });

    // Copy that reads better in chat than on Meta is copy the owner approves and never
    // gets. There is no way to print it differently now, so the rule is about writing it.
    it("tells Blot to fix the ad rather than the way it prints", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research });
      expect(tail).toContain("IF THE COPY LOOKS TOO LONG WHEN YOU WRITE IT, IT IS TOO LONG");
    });

    /**
     * ⚠️ A PICTURE BLOT IS MAKING STILL GETS NO DESCRIPTION IN PROSE. What it would write
     * is not what gets made, so describing it collects agreement for an ad that will not
     * exist — the scar `propose_ad_scenes` was deleted over. The real prompt is in the
     * message now, which is the honest version of the same thing.
     */
    it("still refuses to describe a shot in the reply", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research });
      expect(tail).toContain("Do not describe the pictures");
      expect(tail).toContain("what you would write is not what gets made");
      expect(tail).not.toContain("remake_for_product");
    });

    /**
     * ⚠️ THE REAL FIX IS THAT IT CANNOT SEE THEM. Telling a model not to mention a pricing
     * table sitting in its own context is one instruction against every other instruction.
     * These assert the data is absent, which is the thing that actually holds.
     *
     * ⚠️ THE DAILY BUDGET IS THE ONE EXCEPTION, AND ONLY INSIDE THE AD COUNT. It used to be
     * absent outright, which was right while the ad count was decided elsewhere and became
     * wrong the moment this step chose it — a $50/day set shipped with six ads in it. So
     * the figure may appear in the sentence saying how many ads it funds, and nowhere else:
     * the assertion below is per LINE, because "the budget is absent" and "the budget is
     * only ever a count" are different rules and only the second one is true now.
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
      // The daily figure survives only where it says how many ads it buys.
      const budgetLines = tail.split("\n").filter((l) => l.includes("$300"));
      expect(budgetLines).toHaveLength(1);
      expect(budgetLines[0]).toContain("realistically funds");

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

    /**
     * ⚠️ THE LEVERS REACHED THE MODEL AS FOURTEEN BARE TOKENS. ANGLE_STRATEGIES was a
     * zod enum and nothing else at this step, and ANGLE_STRATEGY_GUIDANCE — which says
     * what each lever is — was rendered only inside generation, which reads an angle
     * already chosen. So the lever an ad pulled was decided by how self-evident its NAME
     * was, and dogfood after dogfood came back pain / urgency / social_proof.
     */
    it("says what each buyer motivation actually is", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research });
      expect(tail).toContain("objection: Corrects a belief");
      expect(tail).toContain("comparison: Sells the switch");
      // Retired ids must still READ on a stored cohort and must never be OFFERED here.
      expect(tail).not.toContain("desire: Ignites aspiration");
    });

    // The motivations several of these rest on are facts, not options: an angle whose
    // fact is missing from the research is not available to write.
    it("names the motivations that need a fact behind them", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research });
      expect(tail).toContain("social_proof needs real reviews or sales");
    });

    /**
     * ⚠️ AN ANGLE IS AN ARGUMENT, AND IT CAN CARRY SEVERAL ADS. The step used to be one
     * ad per angle, so "test this argument two ways" was not expressible.
     */
    it("lets Blot decide how many ads an angle takes", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research });
      expect(tail).toContain("AN ANGLE IS AN ARGUMENT, AND YOU DECIDE HOW MANY ADS IT TAKES");
      expect(tail).toContain("an angle's ads sit together in the list");
    });

    // The one decision being asked for has to arrive with the reasoning behind it.
    // The business read is now a RECORDED field (`opening`), so it is shown verbatim and
    // cannot be skipped by a model that would rather get to the ads.
    it("asks for the business read as a field, not as a layout instruction", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research });
      expect(tail).toContain("who they sell to and what those buyers are actually trying to get done");
      expect(tail).toContain("never a fourth sentence");
    });

    /**
     * ⚠️ WITHDRAWN WITH THE COSTS, AND IT SHOULD NOT HAVE BEEN. Scoping this step to the
     * creative half correctly took the pricing and the account out, and took the record
     * of which angles had already won or lost out with them — so the one step that picks
     * angles was the one step blind to how the last ones did. The economics half of that
     * record stays with the build.
     */
    it("sees which angles this product already won and lost on, without their costs", () => {
      const withHistory = { ...research, sections: { ...research.sections, history: {
        campaign_count: 2, last_run_date: "2026-08-01",
        economics: { cpa_cents: { low: 3000, mid: 4000, high: 5000 } },
        creative: { proven: [{ angle: "Hands off", won_campaigns: 2, confidence: "high" }], meta_favored: [], weak: [{ angle: "Cheapest option", lost_campaigns: 1 }] },
      } } };
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research: withHistory });

      expect(tail).toContain("ANGLES THIS PRODUCT HAS ALREADY BEEN TESTED ON");
      expect(tail).toContain("Hands off");
      expect(tail).toContain("Cheapest option");
      // Evidence, never a rule — repeating last quarter's winner forever is how a set
      // stops testing anything.
      expect(tail).toContain("keep bringing arguments it has never run");
      // The cost band is media-buying evidence and belongs to the build.
      expect(tail).not.toContain("$40");
    });

    it("renders nothing for a product with no angle history", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research: { ...research, sections: { ...research.sections, history: { campaign_count: 0, creative: { proven: [], meta_favored: [], weak: [] } } } } });
      expect(tail).not.toContain("ANGLES THIS PRODUCT HAS ALREADY BEEN TESTED ON");
    });

    /**
     * ⚠️ THE STEP THAT PICKS THE AD COUNT HAS TO KNOW WHAT THE BUDGET READS. Dogfooded
     * 2026-09-21 (conv 80ca628e): $50 a day, six ads, $8.33 a day each against a $94
     * category estimate per lead — every ad eleven days from its first result, so the set
     * only looked like a test. The budget was withheld here on purpose, from back when the
     * ad count was decided elsewhere; letting Blot choose the count without it is what
     * turned a good rule into this.
     */
    it("says how many ads the budget can actually read", () => {
      const priced = { ...research, intake: { ...research.intake, daily_budget_cents: 5000, goal: "free signups" }, sections: { ...research.sections,
        economics: { priced: true, leads_likely: true, options: [{ priced: true, objective: "LEADS", result_noun: "lead", projected: { cents: 9400 } }] },
      } };
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research: priced });

      expect(tail).toContain("WHAT THIS BUDGET CAN TEST");
      expect(tail).toContain("$50 a day realistically funds about 2 ads");
      // A ceiling on ADS is not a ceiling on angles — two angles where one carries two
      // ads and three angles of one each are the same size.
      expect(tail).toContain("ceiling on ADS, not on angles");
      expect(tail).toContain("Size the whole set to that ceiling first");
    });

    /**
     * ⚠️ THE COUNT ONLY. The pricing table is still withheld: one sentence about how many
     * ads the money buys is the decision this step is making, and the projected cost, the
     * learning floor and the weekly-results maths are still the handoff's. Letting the
     * whole table back in to deliver one number is how the angles got buried the first time.
     */
    it("still withholds the pricing table it derived that number from", () => {
      const priced = { ...research, intake: { ...research.intake, daily_budget_cents: 5000 }, sections: { ...research.sections,
        economics: { priced: true, leads_likely: true, options: [{ priced: true, objective: "LEADS", result_noun: "lead", projected: { cents: 9400 }, projected_cost_display: "$94", learning_floor_display: "$470", what_this_budget_can_learn: "brings in about 3.7 leads a week" }] },
      } };
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research: priced });

      expect(tail).not.toContain("PRICING");
      expect(tail).not.toContain("learning floor");
      expect(tail).not.toContain("3.7 leads a week");
      // And the daily figure never returns as a number to reason from in the intake line.
      expect(tail).not.toContain("daily budget $50");
    });

    /**
     * ⚠️ THE KIT IS EVIDENCE, NOT A MENU. Six live dogfoods on the same product (2026-09-19
     * to 09-21) proposed the wasted-spend pain angle every single time, three of them with
     * near-identical hooks, while five other pain points in the same kit were never used
     * once. The cause was not memory — it was that `pain points:` renders as a list of
     * eight, and a model asked for two or three angles maps item to angle. That is
     * transcription, and transcription is what a strategist is hired not to do.
     */
    it("forbids lifting an angle off the brand kit's own list", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research });
      expect(tail).toContain("THE BRAND KIT IS EVIDENCE, NOT A MENU OF ANGLES");
      expect(tail).toContain("every one of them is a TOPIC, not an argument");
      // The self-check that makes the rule usable rather than merely stated.
      expect(tail).toContain("pasted back into their brand kit and nobody would notice");
    });

    // Synthesis is the job: two facts that are one fear are one angle, and the best
    // argument is often the one the list adds up to and never states.
    it("asks for the argument underneath the list, not the list", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research });
      expect(tail).toContain("the same fear wearing different clothes");
      expect(tail).toContain("an argument you had to build rather than pick");
    });

    /**
     * ⚠️ A WORKED EXAMPLE IN A PROMPT IS A PHRASE THE MODEL WILL REACH FOR. Live
     * 2026-09-21, three minutes after the first version of this brief shipped: it carried
     * the illustration "nobody is minding the store", and the very next dogfood proposed
     * an angle called "Nobody's minding the account". Trading transcription of the brand
     * kit for transcription of the instructions is not progress — it is worse, because
     * the instructions were written without knowing what the business sells.
     */
    it("says its own examples are the shape, never the wording", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research });
      expect(tail).toContain("NOT A PHRASE TO REACH FOR");
      expect(tail).toContain("An angle you lifted from these instructions is the same failure");
      // The illustration that got lifted is gone; the method it taught is not.
      expect(tail).not.toContain("minding the store");
    });

    const withKit = { ...research, sections: { ...research.sections,
      brand: {
        found: true,
        buyer: { who: "founders running their own ads", pain_points: ["$500 spent, no conversions", "creative fatigue in 5 days"], use_cases: ["building a campaign from scratch"] },
        business: { name: "Blot", description: "An AI agent that runs Meta ads.", value_props: ["Agency-level recommendations at 10x the speed"] },
      },
    } };

    /**
     * ⚠️ THE INSTRUCTION AND THE MENU WERE TWO LINES APART. The header said "evidence to
     * reason from and never a list of angles to pick off" and six finished problem
     * statements sat directly beneath it. An instruction competing with its own context
     * loses: across twelve real runs `pain_points` items 2 and 4 became the angles in 12
     * of 12, and `pain` carried 17 of 33 ads.
     *
     * Measured across four variants before shipping — rewriting the list as prose barely
     * moved it, which is the finding that mattered. The format was never the problem; a
     * written conclusion is a menu whatever shape it is printed in. So the conclusions
     * come out of the step that writes the arguments, and everything they were drawn FROM
     * stays.
     */
    it("keeps the kit's conclusions out of the step that writes the arguments", () => {
      const angles = renderCampaignTail({ phase: PHASES.ANGLES, research: withKit });
      expect(angles).not.toContain("$500 spent, no conversions");
      expect(angles).not.toContain("creative fatigue in 5 days");
      expect(angles).not.toContain("building a campaign from scratch");
      expect(angles).not.toContain("Agency-level recommendations at 10x the speed");
      // What they were drawn FROM is exactly what this step needs, and it stays.
      expect(angles).toContain("founders running their own ads");
      expect(angles).toContain("An AI agent that runs Meta ads.");
    });

    /** Every other scope reads those fields as facts, for pricing and the handoff. */
    it("leaves the full kit where it is being read rather than argued from", () => {
      const build = renderCampaignTail({ phase: PHASES.BUILD, research: withKit, angles: AGREED_ANGLES });
      expect(build).toContain("$500 spent, no conversions");
      expect(build).toContain("Agency-level recommendations at 10x the speed");
      expect(build).not.toContain("never a list of angles to pick off");
    });

    /**
     * ⚠️ THE BUYER IS THE OWNER'S OWN ANSWER AND IS NOT BLOT'S TO REPLACE. The label used
     * to read "check the buyer against the product and page before leaning on it", which
     * invited exactly what happened live 2026-09-22: the kit said "founders of product and
     * service businesses who run their own Meta ads, want to save time, and are interested
     * in an AI agent to run them", and Blot opened with "founders who are quietly bleeding
     * money" — a different buyer, invented, in the one field the owner filled in himself.
     */
    it("holds the buyer as the owner's answer while the rest stays evidence", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research: withKit });
      expect(tail).toContain("WHO THE BUYER IS is the owner's own answer and stands");
      expect(tail).toContain("sharpen what moves them rather than deciding they are somebody else");
      // And the brief no longer licenses overruling them along with the stale facts.
      expect(tail).toContain("NOT YOURS TO OVERRULE");
      expect(tail).not.toContain("check the buyer against the product and page");
    });

    /**
     * ⚠️ AN AD A COLD READER CANNOT IDENTIFY IS AN AD THAT SOLD NOTHING. Live 2026-09-22:
     * three ads, none saying the product was an AI that runs Meta ads, and one that never
     * named it at all. The 125-character cut is what squeezes the clause out.
     */
    it("requires every ad to say what the thing actually is", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research: withKit });
      expect(tail).toContain("EVERY AD HAS TO SAY WHAT THE THING IS");
      expect(tail).toContain("a pain with no product attached sells nothing");
      expect(tail).toContain("the reason to write tighter, never the reason to leave out what the thing is");
    });

    /**
     * ⚠️ THEIR PIECES AND THE AD COUNT ARE SET BY DIFFERENT THINGS — what they happen to
     * have, and what the budget can read — so they will often disagree. Silently dropping
     * one of their ads, or padding the set to use them all, are both decisions taken on
     * their behalf about their own creative.
     */
    it("reconciles their own pieces against what the budget reads", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research });
      expect(tail).toContain("WHEN THEIR PIECES AND THE AD COUNT DISAGREE, SAY SO");
      expect(tail).toContain("never silently drop one or pad to fit");
      // Fewer: fill the gap and say how many are yours, so a half-theirs set is not
      // presented as all theirs.
      expect(tail).toContain("Say in one line how many you are making");
      // More: their call, with the cost of it said plainly and a recommendation made.
      expect(tail).toContain("an ad they provided is never cut without them saying so");
    });

    // The choices were agreed one step earlier; re-asking or quietly changing one spends
    // the round trip that step cost and gets nothing for it.
    it("builds on the uses already agreed rather than deciding them again", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research });
      expect(tail).toContain("[THEIR CREATIVES] SAYS WHAT EACH PIECE IS FOR");
      expect(tail).toContain("Do not re-ask what a picture is for and do not quietly change one");
    });

    // The owner is owed the number, not just Blot's obedience to it.
    /**
     * The budget line is rendered by renderAdsDocument from deriveAdCapacity, so there is
     * nothing for Blot to say and no way for it to say a different number. What the brief
     * still owes it is the ceiling to SIZE the set against, which is a different job.
     */
    it("gives Blot the ad ceiling to size the set against", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research });
      expect(tail).toContain("THE BUDGET DECIDES HOW MANY ADS");
      expect(tail).toContain("what this budget can realistically test");
    });

    // feedback_no_hard_blocks: a ceiling Blot can argue past, never one it cannot cross.
    it("lets Blot go over the ceiling as long as it says so", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research });
      expect(tail).toContain("Going over it is a real call you are allowed to make");
      expect(tail).toContain("Going over it without saying is the one thing that is not allowed");
    });

    // No budget stated yet: a ceiling nobody can stand behind is worse than none. Asserted
    // on the sentence, not the heading — the brief names the block to point Blot at it.
    it("renders no ceiling when no budget has been given", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research: { ...research, intake: { goal: "more sales" } } });
      expect(tail).not.toContain("realistically funds");
    });

    // A thumbnail for an ad whose picture does not exist yet is a picture of nothing.
    // Thumbnails are placed by renderAdsDocument from the asset_id on the ad, so there is
    // no instruction left to follow or ignore. Covered in renderAdsDocument.test.js.
    it("leaves the thumbnails to the renderer", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research });
      expect(tail).toContain("a thumbnail for any picture of theirs");
      expect(tail).not.toContain("![thumb:<short name>](<thumbnail url>)");
    });

    it("does not rewrite a set already on record", () => {
      const tail = renderCampaignTail({ phase: PHASES.ANGLES, research, angles: WRITTEN_ANGLES });
      expect(tail).toContain("A QUESTION ABOUT IT IS JUST A QUESTION");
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
    expect(brief).toMatch(/propose_plan_edit/);
    // Their own product economics are theirs to agree to before anything writes them.
    expect(brief).toMatch(/save_product_details[\s\S]*separate yes/);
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
  it("says when the owner's evidence beats the goal's own basis, and asks rather than re-setting it", () => {
    const brief = review({ moved: [{ field: "stated_cost_per_result_cents", from: null, to: 8000, moves: "the evidence the goal cost rests on" }] });
    expect(brief).toMatch(/BETTER evidence about what a result actually costs/);
    expect(brief).toMatch(/do NOT re-set it on your own/);
    expect(brief).toMatch(/ask whether they want you to re-plan/);
  });

  /**
   * ⚠️ THE STALE-NUMBER TRAP. The commitment's break-even was computed at build on the very inputs
   * an owner comes back to correct, so a brief that said "use the figures from that block" had Blot
   * doing the pay-for-itself arithmetic against the number they had just replaced.
   */
  it("forbids quoting the build-time break-even once an input behind it moved", () => {
    const brief = review({ moved: [{ field: "close_rate_pct", from: 10, to: 33, moves: "what a result can cost and still pay for itself" }] });
    expect(brief).toMatch(/BREAK-EVEN IN THAT BLOCK IS NOW HISTORY AND YOU MAY NOT QUOTE IT/);
    expect(brief).toMatch(/consult_budget_assessment gives break-even per SALE/);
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
    expect(quiet).toMatch(/propose_plan_edit/);
    expect(quiet).toMatch(/revise_goal/);
  });

  /**
   * ⚠️ THE HOLD HALF IS THE LOAD-BEARING HALF (owner call 2026-09-25). A model handed levers and a
   * fact will pull a lever; the common right answer is that the campaign is unchanged.
   */
  it("says plainly that most new information changes nothing about the campaign", () => {
    const brief = review({ moved: [{ field: "close_rate_pct", from: 10, to: 33, moves: "x" }] });
    expect(brief).toMatch(/MOST NEW INFORMATION CHANGES NOTHING ABOUT THE CAMPAIGN/);
    expect(brief).toMatch(/It does not move the goal, the budget, the targeting or the ads/);
    expect(brief).toMatch(/does not make a result cheaper/);
    // The ads they approved are theirs.
    expect(brief).toMatch(/you do not rewrite an ad they agreed to/);
  });

  it("puts the owner's instruction above Blot's own read", () => {
    expect(review({})).toMatch(/THEIR INSTRUCTION OUTRANKS YOUR READ/);
  });

  // ⚠️ The goal is not the objective and not target_cpa. Only cost evidence reaches it.
  it("scopes revise_goal to evidence about what a result costs", () => {
    expect(review({})).toMatch(/ONLY on evidence about what a result actually COSTS/);
  });

  // ⚠️ The ask was written and the YES was never wired to the tool. Blot asked, the owner agreed,
  // and Blot declined — the classic half-built handshake.
  it("wires the owner's yes to revise_goal", () => {
    const brief = review({ moved: [{ field: "stated_cost_per_result_cents", from: null, to: 9500, moves: "the evidence the goal cost rests on" }] });
    expect(brief).toMatch(/WHEN THEY SAY YES, CALL revise_goal/);
    expect(brief).toMatch(/do not tell a draft's owner the goal is locked in/);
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
