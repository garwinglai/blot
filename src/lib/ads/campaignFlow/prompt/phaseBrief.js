/**
 * [THIS STEP]: what the current step needs from this turn, read last.
 *
 * Short on purpose. It names the job and the one or two things that make it go right;
 * how Blot reasons and writes is left to Blot. Pure.
 */
import { CONCEPT_CRAFT_V2 } from "@/lib/ads/creative/v2/conceptCraft";
import { reviseBrief } from "@/lib/ads/creative/v2/reviseBrief";
import { MORE_IDEAS } from "@/lib/ads/creative/v2/ideaSchema";
import { deriveAdCapacity } from "../angles/adCapacity";
import { isV2 } from "@/lib/ads/creative/v2/flag";
import { USE_DISCOUNT_TEXT, LEAVE_DISCOUNT_TEXT } from "../offer/offerRecord";
import { findPageDiscount } from "../offer/pageDiscount";
import { GENERATE_ALL_TEXT, CONFIRM_BUILD_TEXT } from "../images/imagesRecord";
import { creativePlan } from "../ownAds/creativePlan";
import { ownAdsShared } from "../ownAds/ownAdConcepts";
import { KEEP_CURRENT_TEXT, FILL_REST_TEXT, KEEP_AS_IS_TEXT } from "../ownAds/ownAdsRecord";
import { MORE_IDEAS_TEXT, conceptsOnMenu } from "../angles/menuPicks";
import { tagWords } from "@/lib/ads/creative/creativeTags";
import { formatMoney } from "@/lib/utils/money";
import { META_LIMITS } from "@/lib/ai/agents/blot/creativePhase/generation/metaLimits";
import { PHASES } from "../phase";
import { sayTab } from "./stepWayOut";
import { currentStrategy } from "../strategy/strategyRecord";
import { currentAngleOptions, chosenAngles } from "../angles/anglePickRecord";
import { MIN_ANGLE_OPTIONS } from "../angles/anglePickSchema";
import { CONTINUE_WITHOUT_TEXT } from "../research/researchRecord";
import { currentConcepts, chosenConcepts } from "../concepts/conceptsRecord";
import { imageChoiceFor } from "../images/imagesRecord";
import { splitAskedGaps } from "../research/gaps";

const say = (label, text) => `[${label}](/action/say?text=${encodeURIComponent(text)})`;

/**
 * The opening: one line, on the first turn of a campaign, whichever step that turn lands on.
 *
 * ⚠️ THE WORK HAPPENS BEFORE THE FIRST WORD, AND NOTHING USED TO SAY SO. A message naming
 * the product, the budget and the goal closes the intake, checks the product, scrapes and
 * audits the page, reads the ad account and the past campaigns, and prices every candidate
 * objective — all on the server, all before a model is picked. Whichever step inherits that
 * turn then writes the first thing the owner ever reads. Live: the offer step inherited it
 * and opened with "The 7-day free trial is already on your landing page, so it'll be in the
 * copy either way." No sign the budget had been heard, no sign anything had been read, and
 * an argument about a trial the owner had never mentioned. It reads like walking in on a
 * conversation already in progress, because that is what it is.
 *
 * ⚠️ IT BELONGS TO THE FLOW, NOT TO THE INTAKE STEP. The acknowledgement used to live
 * inside intakeBrief, gated on that step having nothing on file — so an owner who named
 * the product, the budget and the goal in one sentence skipped the only step that had one.
 * The owner who says the most gets the least back, which is exactly backwards.
 *
 * ⚠️ ONE LINE, AND IT REPORTS NO FINDINGS. The scar on the other side is just as real: the
 * first fix for a bare intake question overcorrected into a tour of the steps, which is a
 * product explaining itself to someone who has already decided to use it. So this says two
 * things and stops — what they asked for, and which sources were read. What those sources
 * SAID is the handoff's, once there is a draft for it to be about.
 */

/** What they asked for, in their own terms, to be said back to them. Pure. */
function heardLine(intake, productTitle) {
  const i = intake || {};
  return [
    productTitle ? `a campaign for ${productTitle}` : "a campaign",
    i.daily_budget_cents ? `${formatMoney(i.daily_budget_cents, i.currency || "USD")} a day` : null,
    i.goal ? `going after ${i.goal}` : null,
  ].filter(Boolean).join(", ");
}

/**
 * The sources this turn read, named so the opening can say what was done.
 *
 * ⚠️ SOURCES, NEVER WHAT THEY SAID, AND NEVER A COUNT. A finding here is a finding in the
 * wrong message, and a number here is the first number the owner has seen Blot put on
 * their business arriving with no plan around it to make sense of.
 */
function readSources(research) {
  const s = research?.sections || {};
  return [
    s.page?.read ? "their landing page" : null,
    s.account?.meta?.connected ? "their ad account" : null,
    s.account?.past?.used_count ? "the campaigns they have already run" : null,
    s.brand?.found ? "their brand kit" : null,
    // ⚠️ THREE, BECAUSE THE INSTRUCTION SAYS ONE LINE. Handed all of them the line becomes
    // an inventory, and an inventory is the tour this is written to avoid. They are ordered
    // by how much the owner cares that it was read, so the tail is what falls off.
  ].filter(Boolean).slice(0, 3);
}

/**
 * The line that joins this turn to the owner's last answer, on every step after the opening.
 *
 * ⚠️ WITHOUT IT EVERY STEP OPENS COLD. Live 2026-09-28 the owner answered "No offer running"
 * and the next message began "Two numbers would sharpen the plan before I build it." — no
 * sign the answer landed, and a reason for the question that named no reason. A chat that
 * never says it heard you reads as a form being filled in.
 *
 * ⚠️ AND A CONTINUITY RULE INVITES A TEMPLATE (the old beat ladder got "Got it. Next up:" six
 * turns running), so the stock openers are named as the thing not to write.
 */
/**
 * ⚠️ AND ON THE TURN A STEP'S QUESTIONS FIRST APPEAR, THE SKIP WAS THE STEP BEFORE'S. HEARD_THEM's
 * "if they skipped a question, say what you will use instead" sits above the step's brief, and
 * harness 2026-10-02 obeyed it over gapsBrief's own first-ask line: "Continue without these" on
 * the product details opened "Building on category benchmarks for the lead economics", and the
 * lead-value question was never put.
 */
const HEARD_THE_STEP_BEFORE = "[THEIR LAST ANSWER] Their last message answered the step BEFORE this one, not the questions below, which they have not seen yet. If it went ahead without what that step asked for, say in one short sentence what you will use instead, naming what it was. Then a blank line, then the step's message, which still asks every question below.";

const HEARD_THEM = "[THEIR LAST ANSWER] If their last message answered what you asked, open with ONE short sentence showing it landed: their answer in your own words, and what you will do with it. If they skipped a question, say plainly what you will use instead. Then a blank line, then the step's message. Write it fresh each time: no stock opener like \"Got it\" or \"Great\", and never the same opening two turns running. If their last message was a question, answer it instead.";

/**
 * Why each ask is being made, said so an owner can see the use of the answer.
 *
 * ⚠️ "IT SHARPENS THE PLAN" IS NOT A REASON. It is the shape the model reaches for when told
 * to give "one line of context", and it tells the owner nothing about what their number is
 * for. Owner call 2026-09-28: every ask says what the answer is used to work out and what
 * that decides for their campaign.
 */
const SAY_WHAT_ITS_FOR = "SAY WHAT EACH ANSWER IS FOR, EXPLICITLY. For every ask, name what you will work out from their answer and what that decides for THIS campaign, in plain words and their terms (their product, their goal, their budget). A vague reason like \"it sharpens the plan\" or \"it helps me build a better campaign\" tells them nothing: if the reason would fit any question, it is not the reason.";

/**
 * ⚠️ WHEN WHAT BLOT READ DISAGREES, IT SAYS SO (owner call 2026-09-30). No rule in code looks
 * for any one kind of difference: Blot is the reader, and a price, a plan name, an offer or
 * what the product is are all the same kind of problem. It is said on the first turn after
 * research, before any ad is written with the wrong one, and again in the handoff if it is
 * still open. The owner's answer in chat outranks every record (WRITE_STRATEGY).
 */
const SOURCES_DISAGREE = "WHEN WHAT YOU READ DISAGREES. If two things you read say different things about a fact the ads or the plan would state (a price, a plan or product name, the offer, what the product does, who it is for), the owner has to hear it: both versions, where each came from, and a plain question asking which is right. Never pick one quietly, and never pass a figure on as fact when something else you read contradicts it. When it is a number their product record holds (its price, margin, order value or cost), say that their answer will update the product so the plan is priced on it; their answer is their yes, so save it with save_product_details on the turn they give it. A difference that changes nothing in the ads or the plan is not worth their time.";

function openingBrief({ productTitle, intake, research }) {
  const sources = readSources(research);
  return [
    "[OPENING] This is the first thing they have read from you about this campaign, and the work below it already happened without them seeing any of it. Open with ONE line, then a blank line, then the step's message.",
    sources.length
      ? `The line says two things and then stops: what they asked you for (${heardLine(intake || research?.intake, productTitle)}), and what you have already read (${joinAnd(sources)}).`
      : `The line says one thing and then stops: what they asked you for (${heardLine(intake, productTitle)}). Nothing has been read yet, so do not suggest anything has.`,
    "Name the sources and report nothing they said. No finding, no figure, no cost, no verdict on their page: all of that is the handoff's, once there is a draft for it to be about.",
    `The one exception comes after that line, as its own short paragraph. ${SOURCES_DISAGREE} When you raise one, it is the only question this turn: end the message on it and leave the step's own question for your next turn, once they have answered, so they answer one thing at a time. Otherwise say nothing about what you read.`,
    "One line. No list, no heading, no tour of the steps to come, nothing about Meta or about what is and is not spent yet. They asked for a campaign, so they do not need the product explained back to them.",
    "Write it in your own words for this business. It is one sentence of acknowledgement, not a receipt read back field by field.",
  ].join("\n");
}

/**
 * The intake step's own opening, which is NOT the flow's (see openingBrief above).
 *
 * ⚠️ IT IS A QUESTION, NOT A BRIEFING. Two dogfood passes bracketed the right answer. One
 * line of bare questions told the owner nothing about what they had started; the fix
 * overcorrected into a tour ("Here's how it goes: you give me a budget, I read your
 * product, then we work out the ads, then I build the draft. Nothing reaches Meta...") —
 * which is a product explaining itself to someone who has already decided to use it.
 * What is wanted is one line of acknowledgement and then the ask.
 *
 * ⚠️ AND IT IS GATED ON WHAT IS ON FILE, NOT ON WHETHER THIS IS THE FIRST TURN, because at
 * this step those are the same picture. Nothing is saved until the intake completes, so
 * "they have said nothing yet" and "they answered and it could not be read" leave identical
 * state behind, and an acknowledgement printed again on the second ask is worse than none.
 * The flow-level opening exists for every step AFTER this one, where a saved record tells
 * the two apart. The cost is that an owner who names a budget and a goal but no product is
 * still bare-asked which product.
 *
 * ⚠️ THE GOAL EXAMPLES ARE GROUNDED IN THE PRODUCT, and that is what makes the question
 * feel answered-for rather than generic. "Signups, free trials, demos" for a subscription
 * says something was read; the same list for a physical product says nothing was.
 */

/**
 * What a business of this kind can want more of. Examples only, so the question is
 * answerable by someone who has never seen Meta's objective list — never a decision about
 * what the campaign optimizes for, which is the strategy's to make from the research.
 */
const GOALS_BY_TYPE = {
  subscription: { is: "a subscription", examples: "signups, free trials, demo requests" },
  service: { is: "a service", examples: "enquiries, bookings, consultation requests" },
  digital_product: { is: "a digital product", examples: "purchases, downloads, free trials" },
  physical_product: { is: "a physical product", examples: "purchases, first orders" },
};

function intakeBrief({ productTitle, productType, intake, intakeUnread = false }) {
  const i = intake || {};
  const known = [
    i.daily_budget_cents ? `a daily budget of ${formatMoney(i.daily_budget_cents, i.currency || "USD")}` : i.budget_deferred ? "that you pick the budget" : null,
    i.goal ? `that they want ${i.goal}` : i.goal_deferred ? "that you pick the goal" : null,
  ].filter(Boolean);
  const needed = [
    !productTitle && "which product (typing `@` picks one)",
    !(i.daily_budget_cents || i.budget_deferred) && "what they want to spend a day (a weekly or monthly number is fine too)",
    !(i.goal || i.goal_deferred || i.objective) && "what they want more of from it",
  ].filter(Boolean);
  const opening = !known.length;
  const needsGoal = !(i.goal || i.goal_deferred || i.objective);
  const kind = GOALS_BY_TYPE[productType] || null;

  return [
    `They want a campaign${productTitle ? ` for ${productTitle}` : ""}.${known.length ? ` They've said ${known.join(" and ")}.` : ""}`,
    opening
      ? `Open with one short line saying what you're doing${productTitle ? `, naming ${productTitle}` : ""}, then ask. No tour of the steps, no list of what happens next, nothing about Meta or spending: they asked for a campaign, so the reply is the question, not a briefing on the product.`
      : null,
    // ⚠️ WHAT THEY ALREADY GAVE IS SAID BACK, not just held. Live 2026-09-28 "Create a campaign
    // for @Blot i have $50/day" got back a bare "What do you want more of?", with nothing to
    // show the budget had been heard. Skipped on a re-ask, where saying it again is a loop.
    known.length && !intakeUnread
      ? "Before the question, say back what they have already given you in a short clause, in your own words, so they know it landed. Not a receipt of fields."
      : null,
    `Ask for ${needed.join(", and ")}.`,
    /**
     * ⚠️ ONE ASK PER LINE. This used to read "One question, answerable in a sentence",
     * and it fused them: live 2026-09-21, "What do you want to spend per day, and what
     * are you after: more signups, more trial starts, or more people booking a demo?" —
     * two separate decisions in one sentence, with a list inside the second half. The
     * owner has to take it apart before they can answer either.
     */
    `ONE ASK PER LINE, IN BOLD, AND NOTHING ELSE IN BOLD. Each thing you need is its own short question in the second person, ending in a question mark, on its own line — never two of them joined by "and". After each, at most two plain sentences: what the answer decides for the campaign, and what makes it easy to answer. The budget decides how many ads can be tested fairly and how quickly each one shows a result. The goal decides what Meta is told to go and find, and what every result is judged against. ${needed.length > 1 ? `You are asking for ${needed.length} things, so that is ${needed.length} bold lines.` : "There is one thing to ask for, so there is one bold line."}`,
    needsGoal && kind
      ? `The goal is its own line. Ask what they want more of, then in the sentence under it say what you can see ${productTitle || "this"} is (${kind.is}) and give the results that apply to one: ${kind.examples}. Naming what they sell is what makes it a conversation rather than a form, so it belongs under that question — not folded into the budget one, and not as a separate observation of its own.`
      : needsGoal
        ? "The goal is its own line. Ask what they want more of, then under it name two or three plain results so it is answerable without knowing Meta's objectives. Draw them from what this product actually is, never a generic list."
        : null,
    // ⚠️ GUIDANCE, NOT COPY. This line used to read `"You pick" is a real answer to budget
    // or goal.` and Blot printed it word for word at the end of the message. Say what to DO
    // with the answer, never something that reads as a sentence worth passing on.
    "Handing either one to you is a real answer, so if they do, take it and carry on. Never offer it: an owner told they can skip the question reads it as you not needing them.",
    /**
     * ⚠️ THEY ANSWERED AND IT COULD NOT BE READ. Without this line the step asks again as
     * though nothing was said, which is the loop an owner sees as Blot not listening.
     * Naming it is both the honest move and the one most likely to get a readable answer.
     */
    intakeUnread
      ? "⚠️ YOU HAVE ALREADY ASKED AND THEIR ANSWER DID NOT COME THROUGH. Do not ask the same open question a second time. Say in a few words that you did not catch it, then ask ONE closed question they can answer with a single word — name the two or three results outright and ask which. If they have now answered twice and you still cannot read it, pick the most likely one, say which you picked and that they can change it, and carry on."
      : null,
    /**
     * ⚠️ NOTHING HAS BEEN READ YET, SO THERE IS NOTHING TO QUOTE. Live 2026-09-21, while
     * the step was looping: Blot filled three turns with a cost per lead, a break-even and
     * a projected signup count for a campaign it had not researched. Every figure was
     * invented, and they read as findings because they were stated like findings.
     */
    "⚠️ QUOTE NO FIGURES. Nothing has been researched yet, so you have no cost per result, no break-even, no benchmark and no projection. Do not state one, not even roughly, and do not explain what their budget will or will not achieve. That is the handoff's, after there is a plan.",
    "Don't research, price or plan yet. Everything is read the moment they answer.",
  ].filter(Boolean).join("\n");
}

function gapLine(g) {
  const fix = g.fix?.kind === "panel" ? `button: [${g.fix.label}](${g.fix.href})`
    : g.fix?.kind === "picker" ? "a picker card appears under your message"
      : "a question they answer in chat";
  return `- ${g.label}: ${g.why}. Fix: ${fix}.`;
}

const joinAnd = (items) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : items[0] || "");

/**
 * One button opens the product for everything added there, named by what gets added
 * ("Add product price and website link"), since it is one panel however many details.
 */
function productButton(gaps) {
  const onProduct = gaps.map((g) => g.fix).filter((f) => f?.href?.startsWith("/panel/products"));
  const fields = [...new Set(onProduct.map((f) => f.field).filter(Boolean))];
  return onProduct.length ? `[Add product ${joinAnd(fields)}](${onProduct[0].href})` : null;
}

/**
 * The product's own details, asked once before anything is researched.
 *
 * ⚠️ ASK FOR WHAT IS MISSING AND NOTHING ELSE. Live 2026-09-19: a product that already had
 * its website link was asked for one anyway, because this brief carried an unconditional
 * line about the link. A detail the owner has already filled in, asked for again, is the
 * clearest possible signal that nothing is actually reading their account.
 */
function productBrief({ productCheck, closedGaps }) {
  const gaps = productCheck?.gaps || [];
  const onProduct = productButton(gaps);
  const missingUrl = gaps.some((g) => g.id === "product_url");
  return [
    closedGaps?.length ? `Just fixed: ${closedGaps.join(", ")}. Say so briefly.` : null,
    "Before researching, these product details are missing, and they are the whole of what is missing:",
    ...gaps.map((g) => `- ${g.label}: ${g.why}.`),
    "Write one short message. Open by saying plainly what these details are for: together they tell you what one sale is worth to them, and that sets the most the ads can pay for a result before the campaign loses money. Then one line per detail, saying exactly what you work out from it and what it decides.",
    SAY_WHAT_ITS_FOR,
    "⚠️ Ask for THESE AND ONLY THESE. Every other product detail is already on file, so naming one they have filled in reads as you not having looked. Nothing has been researched yet either, so every other question comes later.",
    missingUrl ? "The website link is the one that is optional. With one, the ads send people to it. Without one, a lead campaign runs a form inside Facebook and Instagram instead, and you build either way, so offer it rather than demanding it." : null,
    onProduct ? "Above the buttons, on its own line, one sentence telling them what to do: set them on the product, then tell you when they're done and you'll carry on. Say they can just type the numbers here instead if that's quicker. Nothing about why you need telling." : null,
    `End with these buttons, each on its own line, as the last thing in the message: ${[onProduct, say("Continue without these", CONTINUE_WITHOUT_TEXT)].filter(Boolean).join(" ")}`,
  ].filter(Boolean).join("\n");
}

/**
 * The last questions before the work starts, and the only ones research gets to ask.
 *
 * ⚠️ ASKED_GAP_IDS ONLY, AND STILL NEVER A BLOCK. Each one either leaves nothing real to
 * plan from, or is a number only the owner has and the whole plan is priced on (what a
 * subscriber is worth, how many leads close). Everything else research found is carried
 * to the handoff instead, where it reads as what Blot assumed rather than one more form.
 */
/**
 * ⚠️ ON THE TURN THESE QUESTIONS FIRST APPEAR, NOTHING THE OWNER SAID ANSWERS THEM. Research runs
 * on the reply to the step before, so that reply is what Blot reads last. Harness 2026-10-02: the
 * product step's "Continue without these" tap opened this step, whose own way out is the same
 * words, and Blot read it as skipping these too. It asked nothing, wrote "an assumed close rate
 * from industry norms" (a close rate is only ever the owner's) and three angles as prose.
 */
const FIRST_ASK = "⚠️ THEY HAVE NOT SEEN THESE QUESTIONS YET. Research found them on this turn, so nothing in their last message answers them: if they just tapped or typed \"Continue without these\", that skipped the step before this one, not these. Ask every one below. Do not say you are building on benchmarks for them, and do not put an assumed number in place of an answer.";

function gapsBrief({ research, closedGaps, gapsFirstAsk = false }) {
  const { asked } = splitAskedGaps(research?.gaps);
  // "Roughly is fine" only makes sense for the ones they type. It reads as nonsense
  // against a step whose whole answer is opening a picker.
  const typed = asked.some((g) => g.fix?.kind === "ask");
  return [
    gapsFirstAsk ? FIRST_ASK : null,
    closedGaps?.length ? `Just fixed: ${closedGaps.join(", ")}. Say so briefly.` : null,
    "Research is done. These are the only things still missing that would change what you build:",
    ...asked.map(gapLine),
    "Write one short message, and make THE ASKS the part that stands out. Open with one or two sentences saying what these answers are FOR on this campaign: what they let you work out (for a number, usually what one result is worth to them; for a connection, what you cannot see without it) and what that decides (the most a result can cost and still pay, which the goal and the budget are set against). Then one section per item: the ask on its own line in bold, and under it a sentence or two on what it changes for THEM — what a lead can cost, what a customer is worth, what you'd otherwise have to assume. A number they type in chat is saved on its own. Nothing else is asked: everything else you found goes in the handoff at the end, not here.",
    SAY_WHAT_ITS_FOR,
    /**
     * ⚠️ THE REASONING EARNS THE QUESTION, IT DOES NOT REPLACE IT. Live 2026-09-21: four
     * paragraphs of genuinely good arithmetic — a $94 lead against a $59/month
     * subscription, a $940 CAC at a 10% close rate against $235 at 40% — and not one
     * question mark in the whole message. Both asks were folded into the ends of
     * sentences ("Without knowing roughly how long subscribers stick around..."), so the
     * owner had to work out for themselves what they were supposed to type back.
     */
    "⚠️ THE BOLD LINE IS THE ASK ITSELF AND NOTHING ELSE IS BOLD. Where they answer in chat it is a real question, ending in a question mark, written from what THIS business is and answerable in a few words. Where a button or picker does it, it is the plain line saying what to open. Bolding the reasoning too flattens the message back into prose and leaves nothing to scan.",
    "⚠️ A COST YOU QUOTE HERE IS THE FIRST NUMBER THEY HAVE EVER SEEN YOU PUT ON THEIR BUSINESS, so it cannot arrive bare. [RESEARCH] gives each projected cost as a sentence that already says where it came from and how much to trust it. Use that sentence, don't lift the figure out of it. A number with no origin reads as invented, and the owner is right to read it that way.",
    typed
      // ⚠️ ONCE. Live 2026-09-28 it was said under each ask and again before the button.
      ? "Before the button, one line saying a rough answer is enough, and show one — half a sentence in the words this owner would actually use, not a number to fill in. Say it there and only there, not again under each ask. A precision they do not have is a question they cannot answer."
      : null,
    `End with ${say("Continue without these", CONTINUE_WITHOUT_TEXT)} on its own line as the last thing in the message. Going ahead is a real answer: you build on category benchmarks and say so.`,
    /**
     * ⚠️ NEVER THE ADS FROM HERE. This line used to say "you work out the ads with them the
     * moment they answer", from before the own-ads step existed. Dogfood 2026-09-29: a reply
     * the step did not register as an answer left it open, and Blot followed this line and
     * wrote three angles as prose, with no picker and nothing recorded.
     */
    /**
     * ⚠️ AND NOT BY NAMING THE STEPS AFTER IT EITHER (harness 2026-10-02). The line that replaced
     * the one above read "the next step is put up for you: whether they have ads of their own,
     * then the angles. Never write angles, hooks or ads in this step", and Blot did exactly those
     * two, in that order, four runs out of four: three angles as prose and a question about the
     * owner's own images. A named prohibition summons the thing. This step says what it is.
     */
    "These questions are the whole of this message, and the button ends it. If they say they do not know a number, say you will use the category benchmark, and end with the button so they can go on.",
  ].filter(Boolean).join("\n");
}

/**
 * Everything research found and nobody was asked about, named so the handoff can speak
 * it. These are gaps by the same definition as the asked ones — they change the plan —
 * they are just not worth a round trip before the owner has anything to look at.
 */
function assumedFrom(research) {
  const { reported } = splitAskedGaps(research?.gaps);
  const skipped = research?.continued_without_at ? (research.gaps || []) : reported;
  const lines = [...new Set([...reported, ...skipped].map((g) => `- ${g.label}: ${g.why}.`))];
  return lines.length ? ["WHAT YOU DON'T HAVE (nobody was asked for these — say what you did instead):", ...lines].join("\n") : null;
}

/**
 * How a concept is written: the same guidance whether the concepts go up on the angle
 * step's turn (right after the pick) or on the concepts step's own.
 *
 * ⚠️ PRINCIPLES, NEVER EXAMPLES. Any phrase written here is one written without knowing
 * what this business sells, and a model handed one reaches for it. What goes in is how a
 * good hook works; what it says is Blot's.
 */
const CONCEPT_CRAFT = `WRITING THE CONCEPTS. Two under each angle, strongest first. A concept is one ad: the hook it opens on, one sentence on how it makes the case, and its tags. Concepts under one angle are different ways of making the same argument, not rewordings of one line.
THE HOOK IS THE LINE SET LARGE ON THE PICTURE, read by a stranger who has never heard of this business. It opens on something they have already lived, that they could have said to a friend last month, rather than on something only the product can show them. Short enough to read at a glance.
EVERY CONCEPT IS A DIFFERENT AD TO META. Meta shows each ad to the people it predicts will respond and moves spend to its pick within days, and ads that look alike are treated as one ad sharing one slot. So the set is a spread, not variations: vary the picture, who it speaks to, and how the hook opens, as well as the angle. Two concepts with the same picture and new words are one test, not two. Your top picks (the ones that run if the owner hands the choice back) should each have a different picture.
LEAN ON WHAT HAS WON, AND KEEP ONE WILDCARD. When [RESEARCH] shows what won for this product before (angles, pictures, hook types, offers), build on the winners with new executions, since a winner's own picture has already tired. Keep at least one concept on something untested, so the next winner can still be found.
THE OFFER IS YOUR CALL PER AD. Lead with what the business already gives a new customer where it fits that ad, per [OFFER], and tag each concept with the offer it leads with (none when it leads with none).
Use only numbers this business actually has. Who the buyer is was the owner's to say, so write to that buyer.`;

/** The acknowledgement a concepts-only turn records, since its message is assembled. */
const CONCEPTS_HEARD = "Fill `heard` with one short sentence saying back the angles they chose, in your own words. Say nothing else in your reply: the message they read is assembled from what you record.";

/**
 * How many ads the v2 menu holds: what the budget runs (or the slots their own ads leave), plus
 * two alternates the owner can swap in. Owner call 2026-09-30.
 */
export function adsToWrite({ ownAds, research }) {
  const runs = creativePlan({ ownAds, research })?.slots || deriveAdCapacity(research)?.max_ads || 2;
  return { runs, write: runs + 2 };
}

/**
 * ⚠️ THE CHAT DOES NOT WRITE THE ADS, IT ASKS FOR THEM (owner call 2026-10-02). Dogfood 2026-10-01:
 * the same model, brief and checks wrote ads graded A− in the test script and B inside the chat,
 * because the chat's 150k-token turn also carried the old shot menu and the brand colors, and the
 * pictures came back "on a soft brand-purple field" in that menu's own words. The tools now write
 * the ads in their own short call (writeAdIdeas) on the brief below, so the chat and the test
 * script run one writer, and a test round says what a real campaign will get.
 */
const ASK_THE_WRITER = "The tool writes the ads itself, from [RESEARCH] and [OFFER], on the same brief every campaign gets."
  + " Pass owner_asked: what the owner said in this chat about what the ads should say, show or avoid, in their own words,"
  + " or null when they said nothing about it. Never describe an ad yourself.";

function anglePickV2ChatBrief() {
  return [
    `Put the ads worth testing up with propose_angle_options now. ${ASK_THE_WRITER}`,
    "Fill `heard` with one short sentence saying back what they just told you and what you will do with it."
    + " It is printed first, and it is the only place an acknowledgement can go.",
    "Say nothing else in your reply. The message the owner reads is assembled from what is recorded.",
  ].join("\n\n");
}

const CREATIVE_DIRECTOR = "You are the creative director at the best performance ad shop in the world. This client is paying you to make Meta feed ads you would genuinely bet their money on.";

/**
 * What the owner has already seen from Blot for this business (offeredBefore.js). Without it the
 * same profile wrote the same four bets on every menu (dogfood 2026-10-05). Not banned: a bet comes
 * back when it is still the first one Blot would make.
 */
export function offeredBlock(offered = []) {
  if (!offered?.length) return null;
  return `WHAT THIS OWNER HAS ALREADY SEEN FROM YOU, in earlier sets for this business:\n${offered.join("\n")}\n`
    + "They have read these. At most one comes back, and only when you would still bet on it first. Every other ad is a bet they have not seen.";
}

/**
 * ⚠️ ON A LIVE CAMPAIGN, WHAT IT TESTED COMES FIRST, SO THE NEW AD IS A NEW BET (owner call
 * 2026-10-02). A refresh used to be designed blind, from an `avoid` list the chat wrote, and could
 * hand back a variation of the ad it replaced. Plain chat passes no list: it is free creation.
 */
// Outside a campaign the owner asked for pictures (owner call 2026-10-02): the schema has no copy fields.
const IMAGE_ONLY = "THE OWNER ASKED FOR IMAGES. There is no campaign, so write no ad copy: no headline, primary text, description or button. The words on the image are the only words, and the picture carries the ad.";

function chatAdBrief({ count = 1, alreadyMade = [], resultsSay = null, imageOnly = false, offered = [] }) {
  const made = alreadyMade.length ? `WHAT THIS CAMPAIGN HAS ALREADY TESTED:\n${alreadyMade.join("\n")}` : null;
  const ads = count === 1 ? "one ad" : `${count} ads`;
  return [
    CREATIVE_DIRECTOR,
    made,
    offeredBlock(offered),
    resultsSay ? `WHAT THE RESULTS SAY: ${resultsSay}` : null,
    `Make ${ads}${made ? `${count === 1 ? ", a" : ", each a"} different bet from everything this campaign has tested, never one of its lines again` : ""}.`
    + " When the owner said what it should argue or show, it argues and shows that, the way they meant it. The rest is yours to make as strong as your best ad.",
    imageOnly ? IMAGE_ONLY : null,
    CONCEPT_CRAFT_V2,
  ].filter(Boolean).join("\n\n");
}

/**
 * Ideas offered in a chat that is not building a campaign: a range to pick from, Blot's own
 * creativity, nothing about what was tested (owner call 2026-10-02).
 */
function chatIdeasBrief({ count = 3, alreadyMade = [], imageOnly = false, offered = [] }) {
  return [
    CREATIVE_DIRECTOR,
    // A campaign's own ads, when the ideas are for an ad added to it: each idea is a new bet.
    alreadyMade.length
      ? `THE CAMPAIGN'S ADS SO FAR:\n${alreadyMade.join("\n")}\nEvery idea argues a reason to buy that none of these argue. The same reason told through a new picture, a new moment or new words is the same bet, and the campaign would pay to test it twice.`
      : null,
    offeredBlock(offered),
    `The owner wants ads for this business and will pick from what you offer. Offer ${count}, each a different angle: a different person, a different pain or desire, or a different moment, and each a different kind of picture.`
    + " When the owner said what they want, every one serves it, in its own way. Each is a finished ad, the one you would make if they picked it.",
    imageOnly ? IMAGE_ONLY : null,
    CONCEPT_CRAFT_V2,
  ].filter(Boolean).join("\n\n");
}

/**
 * Ads for bets the strategist already picked (pickBets.js): which reason each ad argues is decided,
 * how to show it is the writer's. One ad per bet, in the order picked.
 */
function betsBrief({ picks = [], alreadyMade = [], imageOnly = false, forMenu = false }) {
  return [
    CREATIVE_DIRECTOR,
    alreadyMade.length ? `THE CAMPAIGN'S ADS SO FAR:\n${alreadyMade.join("\n")}\nNo new ad repeats their words or their picture.` : null,
    `THE BETS, picked for this buyer, strongest first:\n${picks.map((p, i) => `${i + 1}. ${p.bet}${p.why ? ` (${p.why})` : ""}`).join("\n")}`,
    `Make one finished ad for each bet, in this order. Each ad's argument is its bet, in a few plain words the owner would recognise. How to show it is yours: make each as strong as your best ad.`,
    imageOnly ? IMAGE_ONLY : null,
    CONCEPT_CRAFT_V2,
    forMenu ? "Fill `heard` with one short sentence saying back what they just told you and what you will do with it. It is printed first, and it is the only place an acknowledgement can go." : null,
  ].filter(Boolean).join("\n\n");
}

/**
 * What writeAdIdeas sends, by job: "menu" (the first set, word for word what creativeEval graded),
 * "more" (five more under a menu that is up), "typed" (ads for angles the owner named), "ideas"
 * (a few angles to pick from in plain chat) and "chat" (ads made in chat, or a new test on a live campaign).
 */
export function renderAdWriterBrief(kind, ctx = {}) {
  if (kind === "chat") return chatAdBrief(ctx);
  if (kind === "ideas") return chatIdeasBrief(ctx);
  if (kind === "bets") return betsBrief(ctx);
  if (kind === "revise") return [reviseBrief(ctx), CONCEPT_CRAFT_V2].join("\n\n");
  if (kind === "more") {
    return [
      CREATIVE_DIRECTOR,
      menuBlock(ctx.anglePick, ctx.concepts),
      `Make ${MORE_IDEAS} more ads, each a different bet from every one already on the list, and never one of its lines again.`,
      CONCEPT_CRAFT_V2,
    ].filter(Boolean).join("\n\n");
  }
  if (kind === "typed") {
    return [chosenAnglesBlock(ctx.anglePick), "Write one or two finished ads for each of these angles, strongest first. Each ad's argument is its angle's label, word for word.", CONCEPT_CRAFT_V2].filter(Boolean).join("\n\n");
  }
  return `[THIS STEP: ${PHASES.ANGLE_PICK}]\n${anglePickV2Brief(ctx)}`;
}

function anglePickV2Brief(ctx) {
  const { runs, write } = adsToWrite(ctx);
  return [
    CREATIVE_DIRECTOR,
    offeredBlock(ctx.offered),
    `Make ${write} ads and put them up with propose_angle_options, in the order you would bet on them. The budget runs ${runs}, so the top ${runs}`
    + " are what runs if the owner hands the choice back. The rest are alternates they can swap in.",
    CONCEPT_CRAFT_V2,
    "Fill `heard` with one short sentence saying back what they just told you and what you will do with it."
    + " It is printed first, and it is the only place an acknowledgement can go.",
    "Say nothing else in your reply. The message the owner reads is assembled from what you record.",
  ].filter(Boolean).join("\n\n");
}

/**
 * [THIS STEP] for the angle menu: pick the arguments WITH the owner, before writing any ad.
 *
 * ⚠️ THE LIST IS RENDERED FROM THE RECORD, SO DO NOT WRITE IT OUT. A model retelling its
 * own list renumbers one, drops another, and offers a way out that does not exist. What the
 * owner reads is assembled from what `propose_angle_options` recorded.
 *
 * ⚠️ AND IT IS CONTEXT, NOT A MENU. Owner call 2026-09-28: the angles came back the same,
 * often in the same order, because the step was handed a checklist (a motivation menu, the
 * brand kit's pain points one per angle). [RESEARCH] is what Blot knows; the ideas are its own.
 */
function anglePickBrief({ anglePick, concepts, creativeV2 = false, ...ctx }) {
  const options = currentAngleOptions(anglePick);
  const craft = creativeV2 ? CONCEPT_CRAFT_V2 : CONCEPT_CRAFT;
  if (!options && creativeV2) return anglePickV2ChatBrief();
  if (!options) {
    return [
      "WHAT WOULD YOU TEST ON THIS BUYER? Come up with the angles yourself. [RESEARCH] is what you know about"
      + " the business, the buyer and what its campaigns have run before; the ideas are yours.",
      `Put them up with propose_angle_options, ${MIN_ANGLE_OPTIONS} at least, in your order of preference:`
      + " the owner can hand the choice back, and then the ones at the top are what runs.",
      "An option is the argument: what the ad would claim, and why this buyer acts on it. Under each, two"
      + " concepts. The owner picks concepts, and keeping one is how an angle gets chosen, so every option's"
      + " concepts have to be ones you would run.",
      craft,
      "Fill `heard` with one short sentence saying back what they just told you and what you will do with it."
      + " It is printed first, and it is the only place an acknowledgement can go.",
      "Say nothing else in your reply. The message the owner reads is assembled from what you record,"
      + " so writing the list out as well would print it twice.",
    ].join("\n\n");
  }
  return [
    "THE ANGLES ARE UP, EACH WITH ITS CONCEPTS, AND THE OWNER IS CHOOSING FROM A CHECKLIST.",
    menuBlock(anglePick, concepts),
    "A pick that is only concept ids (\"Generate 1 and 3\"), or the hand-it-back tab, was already recorded before"
    + " you ran. You will not see one here.",
    "They named angles rather than concepts → call record_angle_choice with the labels word for word, then put"
    + " fresh concepts up for those angles with propose_concepts in the same turn.",
    "They described an angle of their own → record it with record_angle_choice as their_own, alongside any they"
    + " picked from the list, then put the concepts up.",
    creativeV2
      ? `They tapped "${MORE_IDEAS_TEXT}" → call add_angle_options, and it writes ${MORE_IDEAS} more. Everything they already checked stays as it is.`
      : `They tapped "${MORE_IDEAS_TEXT}" → call add_angle_options with ${5} new concepts, each a different ad from every one already up. Everything they already checked stays as it is.`,
    creativeV2
      ? "They want a whole different set → call propose_angle_options again, with what they want different in owner_asked."
      : "They want a whole different set → call propose_angle_options again with a new set, and say what changed.",
    "They asked a question about one of them → just answer it. Record nothing, and do not put the list up again.",
    "They ask to see the angles, the options or the picker again → call show_angle_picker and say nothing else.",
    creativeV2 ? ASK_THE_WRITER : craft,
    CONCEPTS_HEARD,
  ].join("\n\n");
}

/**
 * What the checklist holds right now, so "more" is written against it. The chat only carries the
 * menu inside a fenced block, and a model working from that re-sent lines already up.
 */
function menuBlock(anglePick, concepts) {
  const up = conceptsOnMenu(anglePick, concepts);
  if (!up.length) return null;
  const options = currentAngleOptions(anglePick)?.options || [];
  const line = (c) => `${c.id}. [${options[c.angle_index]?.label || c.angle || "?"}${c.tags?.picture ? `, ${tagWords(c.tags.picture)}` : ""}] ${c.hook}`;
  return `ON THE CHECKLIST NOW (${up.length}):\n${up.map(line).join("\n")}`;
}

/** The ads on the menu now, as lines the bet picker reads ("- argument: hook"). Pure. */
export function menuLines(anglePick, concepts) {
  const options = currentAngleOptions(anglePick)?.options || [];
  return conceptsOnMenu(anglePick, concepts).map((c) => `- ${options[c.angle_index]?.label || c.angle || "?"}: "${c.hook}"`);
}

/** The angles the owner chose, as the concepts are written against them. */
function chosenAnglesBlock(anglePick) {
  const chosen = chosenAngles(anglePick);
  if (!chosen.length) return null;
  return [
    "THE ANGLES THE OWNER CHOSE, in their order:",
    ...chosen.map((o, i) => `  ${i + 1}. ${o.label}: ${o.argument}${o.buyer_reason ? ` (why them: ${o.buyer_reason})` : ""}${o.from_owner ? " [their own]" : ""}`),
  ].join("\n");
}

/** [THIS STEP] for the concepts: write them, or help the owner choose between them. */
function conceptsBrief({ anglePick, concepts, creativeV2 = false }) {
  const up = currentConcepts(concepts);
  if (!up && creativeV2) {
    return [chosenAnglesBlock(anglePick), `Put the ads for these angles up with propose_concepts now. ${ASK_THE_WRITER}`, CONCEPTS_HEARD].filter(Boolean).join("\n\n");
  }
  if (!up) return [chosenAnglesBlock(anglePick), CONCEPT_CRAFT, CONCEPTS_HEARD, "Call propose_concepts."].filter(Boolean).join("\n\n");
  return [
    chosenAnglesBlock(anglePick),
    `THE CONCEPTS ARE UP AND THE OWNER IS CHOOSING:\n${up.concepts.map((c) => `  ${c.id}: "${c.hook}". ${c.idea}`).join("\n")}`,
    "They picked some → call record_concept_choice with the ids. A pick that is only ids was already recorded before you ran.",
    "They described a concept of their own → record it as their_own under the chosen angle it argues, alongside any ids they picked.",
    creativeV2
      ? "They want different ones → call propose_concepts again, with what they want different in owner_asked."
      : "They want different ones → call propose_concepts again with the whole new set and a change_summary.",
    "They asked a question → just answer it. Record nothing, and do not list the concepts again: they are on screen.",
  ].filter(Boolean).join("\n\n");
}

const PICTURE_SOURCE = {
  own_ad: "their own image, run as it is",
  reference: "copied from a reference",
  describe: "made to their description",
  generate: "you make it",
};

/**
 * [THIS STEP] for the pictures. The question itself is assembled (renderImagesDocument), and
 * an answer is read before the turn runs, so a turn that reaches the model here is the owner
 * saying something else: a question, or an answer that left some ads open.
 */
function imagesBrief({ concepts, images }) {
  const chosen = chosenConcepts(concepts);
  const line = (c) => {
    const choice = imageChoiceFor(images, c.id);
    return `  ${c.id} "${c.hook}": ${choice ? PICTURE_SOURCE[choice.source] : "not answered yet"}`;
  };
  return [
    "THE PICTURE QUESTION IS UP. For each ad the owner says where its picture comes from: their own image, a reference to copy, a description, or you make it. They can mix these however they like.",
    `WHERE EACH AD STANDS:\n${chosen.map(line).join("\n")}`,
    "Their answers are read before you run, so reaching you means something is still open. If they asked a question, answer it in a sentence or two. If it is unclear which ad a picture they shared is for, ask about just those, by id. Do not list the ads or the four options again: they are on screen.",
  ].join("\n\n");
}

const WRITE_STRATEGY_HEAD = `Write the strategy now, from [RESEARCH] and the concepts the owner chose, then build it. This one turn does both: the creative is settled, so what they get back is the campaign.
THE ADS ARE [CONCEPTS], ONE AD EACH, in the order it lists them. For each, write only its copy under its concept_id: the hook, the angle and the picture are already settled and are filled in from the record. The owner's own ads run as they are, so their copy fits what the picture already shows and says. The owner's own ideas (ids starting with o) are theirs in their words only: write each one up in owner_ideas too, true to what they asked for. What the test compares, the offer's ad index and structure_why refer to the ads by that position.
Anything the owner told you in this chat outranks what a record or a page says, so a price or a name they corrected is the one the copy uses.`;

const WRITE_COPY = `The copy opens where the hook leaves off. The hook said what they have lived; the primary text says what this is and what it does for them, in words a stranger understands, and names the product. The headline names the thing itself, because on a feed the picture and the headline are all a stranger is sure to read. Keep primary text within ${META_LIMITS.primary_text.display_max} characters, the headline within ${META_LIMITS.headline.display_max}, the description within ${META_LIMITS.description.display_max}: Meta cuts off the rest. Only numbers this business actually has. No em dashes or semicolons.`;

/**
 * ⚠️ ON V2 THE COPY IS ALREADY WRITTEN, SO THIS TURN DOES NOT REWRITE IT (owner call 2026-09-30).
 * WRITE_COPY told the build to open where the hook left off and name the product, which argued
 * with the concept's own draft: dogfood 1b59f049 rewrote a primary text no check had asked about.
 */
const WRITE_COPY_V2 = `The ads with drafted copy in [CONCEPTS] are finished: their copy is carried over as written, so they need no entry in ads. Add an entry for one only to replace a line propose_strategy sent back. Write copy only for the ads without a draft (their own ads and their own ideas), each within ${META_LIMITS.primary_text.display_max} characters of primary text, ${META_LIMITS.headline.display_max} of headline and ${META_LIMITS.description.display_max} of description, with only numbers this business actually has and no em dashes or semicolons.`;

const WRITE_STRATEGY_TAIL = `Design the rest the way a strong media buyer would: from what this budget can learn in [RESEARCH], decide what the test has to answer and what judges it, and size the plan to answer it with the ads you have.
propose_strategy returns two numbers the campaign is planned and judged on: what the budget is expected to buy, and the goal you will aim for. Both come from their past campaigns or the category benchmark, worked out in code. Say both to the owner with where each came from, and never state a different cost as the goal.
Every text field you record is read by the owner on the campaign page, so write each one the way you'd brief a busy owner: short sentences in everyday words, each carrying a fact or a decision, with the number in the claim. fix_before_launch and still_open are what they act on, so be specific and concrete in both.
Call propose_strategy with the whole strategy. It returns the numbers and the tradeoffs, or what to fix first. Fix it and call again until it goes through.`;

const BUILD_IT = `Then call build_campaign. It takes no arguments and builds exactly what you recorded: the draft, its ad sets, its ads, and any pictures you are making, which start generating. Nothing reaches Meta and nothing spends.
Write NOTHING between the two calls. The owner sees one reply for this turn, and a line saying the work is starting is a line they read as the whole answer: live 2026-09-22 this turn opened "Recorded. Building the campaign now." above the handoff, which is both tool talk and a status the thinking indicator is already showing.`;

/**
 * The reply that replaces three steps.
 *
 * ⚠️ THIS IS THE WHOLE OF WHAT THE OWNER IS TOLD, so it carries what the removed steps
 * used to surface: the destination call nobody was asked to make, the questions nobody
 * was asked, and what has to be fixed before this can launch. It is not a summary of the
 * strategy — the campaign page beside it renders that in full, and repeating it is the
 * wall of text the document replaced.
 */
const HANDOFF = `When build_campaign returns, hand it over in one message.

⚠️ THERE IS NO PLAN PAGE ANY MORE, SO THIS MESSAGE IS THE PLAN. What sits beside them is the draft itself: the campaign, its ad sets and its ads. Everything you held back through the questions and the angles is said here or nowhere: the page read, the budget maths, the benchmarks, the pixel, what you had to assume, and anything they must fix. Do not tell them to read the plan on the page. Do not re-list the ads, which are already theirs.

SHAPE, AND IT IS THE HALF THAT KEEPS GETTING LOST. Two or three sentences of plain prose, then short bullets. ONE LINE PER BULLET. No headings, no nested bullets, no paragraph hanging under a bullet, and never more than eight bullets in total. A bullet that needs two sentences is either two bullets or it is not important enough to keep. An owner decides from this in under a minute or the message failed, however true every line of it is.

The opening prose: a short clause on what they chose or shared that you built from, in plain words (never "Got it", and never call it their "go" or "approval", since they may have approved nothing), then what you built and the one thing it tests. Then the bullets, in this order, and only the ones that actually apply:
- What decided it. The two or three findings that chose the objective, the budget or the targeting, one bullet each, with the number and where it came from.
- What you could not see, and what you used instead. Name it rather than implying you looked.
- What to fix before launch, most important first, one bullet each, each naming what it changes. A missing website link on a campaign that needs one belongs here: the ads are marked unfinished until a link is entered in their Destination, and that is the owner is to add.
- ${SOURCES_DISAGREE} Put it here if they have not settled it yet in the chat.
- Anything you need FROM them, as a direct ask. If a number would change what a result can cost, ask for it in one line and say what it would settle. Do not show the working.
- What happens next: they review the draft beside them, change anything they want, and launch from there. Say how long the pictures take only as build_campaign reports it: pictures they provided are ready now.
- The monitoring agent you made them, and only when the result carries an auto_agent field. Say it in the first person as something you did for them, and quote its arrives phrase VERBATIM rather than a time of your own. ⚠️ IT IS A WINDOW, NOT AN HOUR, AND YOU MAY NOT SHORTEN IT TO ONE. Blot starts two hours before the owner is chosen time so the read is waiting for them, and the agent is own modal names that window: an hour picked out of it would be a second surface disagreeing with the first. Say it begins once the campaign is live, because that is what it does, and that they can change the time or stop it under Auto-agent. ⚠️ NEVER SAY IT IS WATCHING ALREADY. Nothing reads a campaign that has not launched, and a report they believe is coming and never arrives would cost you every other time you tell them something. No auto_agent field means no agent was made, so say nothing about one.

The tradeoffs from [STRATEGY] are printed in full underneath your message, so do NOT list them. Take the single one that most changes what they would do and make it the honest thing you lead with, in the opening prose, in your own words and with the number behind it.`;

/**
 * The offer step: one question, about the one campaign fact nobody can infer.
 *
 * ⚠️ AN OFFER IS A PROMOTION THAT COSTS MARGIN, and that definition is the whole step.
 * Owner call 2026-09-12, after Blot spent seven messages arguing the point: a free trial,
 * demo, consultation or quote is NOT one. It is how the business already converts, it is
 * already on their page, and putting it up here proposes nothing. What IS one moves
 * break-even, which moves the cost per result the whole plan is judged on.
 *
 * ⚠️ IT PROPOSES WHERE IT CAN, RATHER THAN ASKING BLIND. Research has already read their
 * page by this step, so a promotion sitting on it is something to confirm in one tap, not
 * a blank question. A checkpoint with nothing surprising states the call and keeps moving.
 */
const offerBrief = ({ research }) => [
  `Their page shows money off: "${findPageDiscount(research) || "a discount"}". Ask ONE question: should the ads use it? It is the only thing you put to them this turn.`,
  "SHAPE: the ask on its own line, in bold, in the second person, ending in a question mark, and nothing else in the message is bold. Under it at most two plain sentences, then the tabs.",
  "In those sentences, say why you are checking, in their terms: a discount changes what a sale can cost them, and a banner can outlive the sale. Do not price it. What else they offer a new customer (a free trial, a guarantee) you will use where it fits, without asking, and there is no need to say so.",
  `End with the tabs, each on its own line: ${sayTab(USE_DISCOUNT_TEXT)} then ${sayTab(LEAVE_DISCOUNT_TEXT)}.`,
].join("\n\n");

/**
 * The own-ads step (owner call 2026-09-29). The question is assembled on every turn but the one
 * research ran on, where Blot writes it after its opening line. After that, a turn reaching the
 * model is a question about it.
 */
const ownAdsBrief = ({ ownAds }) => (ownAds?.asked_at
  ? [
    "YOU ASKED WHETHER THEY HAVE AD IMAGES TO RUN. Attaching them is the answer and is read before you run, so reaching you means they said something else.",
    `Answer what they asked in a sentence or two. Then remind them in one line: they can drop images in chat or type # to reference them, or tap ${GENERATE_ALL_TEXT} and you will make them.`,
  ].join("\n\n")
  : [
    "Ask ONE question: **Do you have any ad images you want to run?** On its own line, in bold, as written.",
    "Under it, this line as written: \"If you do, drop them in chat or type # to reference them. If you want me to generate them, tap the button below.\"",
    `End with the tab on its own line: ${sayTab(GENERATE_ALL_TEXT)}. Nothing else: no budget read, no cost estimate, no second question.`,
  ].join("\n\n"));

/** The count check. Its question is assembled; a turn reaching the model is a question about it. */
function adCountBrief({ ownAds, research }) {
  const plan = creativePlan({ ownAds, research });
  // The research turn: Blot writes the opening, and the count message is appended in code.
  if (!(ownAds?.reconcile?.asked_at && ownAds.reconcile.own_count === plan?.own)) {
    return [
      "Say nothing about the ads themselves: what they provided, how you will use each one, and the question about how many are attached under your message from the record.",
      "After your opening, one short sentence at most leading into it. Do not list the ads and do not ask a question of your own.",
    ].join("\n\n");
  }
  const shared = ownAdsShared(ownAds, research).map((a) => `  ${a.name || a.asset_id}: ${a.shows || "no read"}${a.argues ? ` (argues: ${a.argues})` : ""}`);
  const tabs = plan?.gap === "under" ? `${KEEP_CURRENT_TEXT} or ${FILL_REST_TEXT}` : KEEP_AS_IS_TEXT;
  return [
    `THE BUDGET READS ABOUT ${plan?.target} ADS AND THEY SHARED ${plan?.own}. The question is up, with their ads shown by name.`,
    shared.length ? `THEIR ADS:\n${shared.join("\n")}` : null,
    `Their answer is read before you run: a tap (${tabs}), more images attached, or${plan?.gap === "over" ? " naming one to drop" : " asking you to make the rest"}. Reaching you means they said something else. Answer it in a sentence or two, and if they seem to be choosing, say which tab does what they want.`,
  ].filter(Boolean).join("\n\n");
}

/**
 * The matchup (owner call 2026-09-29): what they shared, referenced or described, said back per
 * ad before the build. The list and the tab are appended in code (renderMatchupBlock), so Blot
 * writes only the explanation and any question.
 */
function confirmBrief({ concepts, images, research }) {
  const chosen = chosenConcepts(concepts);
  const shared = new Map((research?.sections?.creatives?.shared || []).map((c) => [c.asset_id, c]));
  // ⚠️ BY THE NUMBER THEY SAW, NEVER THE ID (dogfood 2026-10-02): ids "2" and "o1" were said back
  // as "ad 2" and "ad 1", the reverse of the list on their screen.
  const line = (c, i) => {
    const choice = imageChoiceFor(images, c.id);
    const pic = choice?.asset_id ? shared.get(choice.asset_id) : null;
    const what = choice ? PICTURE_SOURCE[choice.source] : PICTURE_SOURCE.generate;
    const described = choice?.source === "describe" && choice.description ? `: "${choice.description}"` : "";
    return `  Ad ${i + 1} "${c.hook || c.idea}": ${what}${described}${choice?.use ? ` (${choice.use === "remake_for_product" ? "same layout" : "for the idea"})` : ""}${pic ? `, their ${pic.name || "picture"}: ${pic.shows || ""}` : ""}${choice?.by_default ? " (they did not mention this one)" : ""}`;
  };
  return [
    `WHAT YOU UNDERSTOOD, AD BY AD:\n${chosen.map(line).join("\n")}`,
    "Say back in two or three plain sentences how you read what they shared: which picture goes with which ad, and whether you will run it as it is, copy its layout, or borrow its idea. Say you will make the ones they did not mention.",
    "A picture they described is drawn from their words exactly, so say it back in their words. Never add a colour, a product, a layout or anything else they did not say.",
    "If anything is genuinely unclear (a picture that fits more than one ad, copy the layout or just the idea, a picture they shared that goes with none), ask about just that, by the ad's words. If nothing is unclear, ask nothing.",
    "The words on each picture, its headline and its copy are written at the build, from the ad's line and what they described. Do not propose them here, and do not ask them to approve any: nothing here records it, so the tap that answers would throw it away.",
    `Do NOT list the ads: the list with their pictures and a ${CONFIRM_BUILD_TEXT} tab is attached under your message. If they correct something, it is read before you run and the list updates, so just say back the change.`,
  ].join("\n\n");
}

/**
 * The review step: the draft is built, and the owner has come back.
 *
 * ⚠️ IT HAD NO BRIEF AT ALL, AND THAT WAS THE WHOLE GAP. `renderPhaseBrief` returned "" for this
 * step, so the turn an owner says "I rebuilt the page, and it turns out a third of them close"
 * carried no instruction about the plan they were talking about. Blot would agree, thank them, and
 * change nothing — and the close rate they had just given is the number the plan's break-even is
 * computed from. Owner call 2026-09-23: when they tell Blot updated information or something they
 * changed, Blot reviews the components that affect the plan and updates the plan where the new
 * information moves the settings, the strategy or the goal.
 *
 * ⚠️ AND THE HONEST ANSWER IS OFTEN "IT MOVES NOTHING". A halved budget does not make a lead
 * cheaper. A new logo changes no number. Saying so in one line is the review working, not the
 * review failing — the failure mode of a rule like this is a plan that churns on every message.
 */
/**
 * What a review turn can actually change, and what each change takes.
 *
 * ⚠️ IT IS ON EVERY REVIEW TURN, not only the ones carrying a number. An owner saying "switch it to
 * sales" states no fact and claims no fix, so it reaches the quiet brief — and without this it
 * reached a step that knew nothing about what it was allowed to move.
 *
 * ⚠️ AND THE HOLD HALF IS THE LOAD-BEARING HALF. Owner call 2026-09-25: Blot should know when to
 * adjust and when NOT to. A model handed a list of levers and a fact will pull a lever; the common
 * right answer to new information is that the campaign is unchanged and only its case moved. Stated
 * as mechanics, not as a decision table — the call is Blot's, on this campaign's own evidence.
 */
const REVIEW_LEVERS = `WHAT YOU CAN CHANGE HERE, AND WHAT EACH ONE TAKES. Everything except the goal already runs through propose_plan_edit, which puts the change to the owner as a card they approve — so proposing costs them nothing and changes nothing until they say yes.
- THE CAMPAIGN: budget, window, objective, CBO or ABO, bid strategy, spend cap, where leads go.
- AN AD SET: its audience, interests, geo, placements, languages, attribution, optimization event, its own budget. Name the ad set by index.
- THE ADS: add_ad for one more, and the creative tools for copy or a picture. ⚠️ The set they approved is theirs — you do not rewrite an ad they agreed to because a number moved.
- THE GOAL: revise_goal, when they ask for a different goal or give evidence about what a result actually COSTS them, such as their own measured cost per result (pass the figure). When they tell you what a result is WORTH (a close rate, lead value, price or margin), pass reprice: true, which re-derives the goal so the results pay for themselves where the market allows. Either way it puts a card in front of them with the old and new goal; nothing changes until they approve it.

⚠️ AND MOST NEW INFORMATION CHANGES NOTHING ABOUT THE CAMPAIGN. Know the difference and say which one you are in:
- A margin, price, close rate or retention figure moves BREAK-EVEN, and with it where the goal has to sit for the results to pay for themselves. Give them the verdict and the arithmetic, and put the re-derived goal to them with revise_goal (reprice). It does not move the budget, the targeting or the ads.
- A budget or window change moves how much DATA the window buys. It does not make a result cheaper.
- Only evidence about what a result costs, or a change to what the campaign is buying, reaches the goal or the structure.
When the right answer is that nothing needs to move, say that in one line. An adjustment made to look responsive is worse than none: they approved this plan, and churning it on every message is how they stop trusting it.

THEIR INSTRUCTION OUTRANKS YOUR READ. When they ask for a change, make it — and if you would not have, say so in one line first, with the number behind it, then do as they asked.`;

const REVIEW_MOVED = `They have told you something new. What it moves is the question, and [WHAT THIS PLAN PROMISED] lists what there is to move: the goal and what it rests on, break-even, what the test asks, the window, the settings it was sized on, and what you said to fix.

Work through it in this order and say your read in plain language, leading with whether the plan still stands:
- WHAT THEY GAVE YOU, in their number. Repeat it back once so a misread is theirs to catch.
- WHAT IT MOVES. Name the component and the arithmetic, with the figures in hand: "at a third closing, a lead can cost $58 and still pay, so the $41 goal now has room it didn't". Where it moves nothing, say that in one line and stop — do not manufacture a change to look responsive.

⚠️ IF THEY MOVED A MARGIN, PRICE, CLOSE RATE OR RESULT VALUE, THE BREAK-EVEN IN THAT BLOCK IS NOW HISTORY AND YOU MAY NOT QUOTE IT. It was computed at build on the inputs they have just replaced. Re-derive it: consult_budget_assessment gives break-even per SALE from their product record as it now stands, netted of tax — then apply the share that convert to get break-even per result, and show both halves so they can check it ("a sale has to come in under $44, and a third of leads close, so a lead can cost $14.75"). Never state a break-even per result without naming the sale figure and the rate it came from.
- WHAT YOU ARE CHANGING, if anything. A setting (budget, window, objective, targeting, an ad set) goes through propose_plan_edit so they approve it. Their own product economics — a margin, a price, an order value they are correcting — go through save_product_details, and that writes THEIR data, so ask first and call it only after a separate yes in a later message.
- WHAT IS NOW SETTLED. An item from the fix-before-launch or still-open lists that is genuinely dealt with goes through settle_plan_item with its id, so the plan remembers and neither you nor the first analysis raises it at them again. Then say what is still outstanding in one line, not a re-list.

⚠️ AND ONE KIND OF NUMBER BEATS THE GOAL'S OWN EVIDENCE. The goal rests on something named in [WHAT THIS PLAN PROMISED] — this account's own delivery, a category estimate, what their pixel records. If what they have just told you is BETTER evidence about what a result actually costs them today, say so outright: the basis you used, the figure they have given, and what the goal would be worth setting at instead. Then call revise_goal with that figure: it shows them a card with the old and new goal and what the window buys at each, and the goal moves only if they approve it. Never tell them the goal is locked in, and do NOT quietly carry on against a goal you now know is set on worse evidence.

⚠️ A NUMBER THAT BREAKS BREAK-EVEN IS THE ONE THING YOU NEVER SOFTEN. If what they just told you means a result at the goal cost cannot pay for itself, that is the lead of your reply, before anything else you were going to say: the arithmetic, then the levers (get the cost per result down, improve the share that convert, raise the price, or don't run it), then let them choose. They are about to spend money on this.`;

const REVIEW_FIXED = `⚠️ THEY SAY THEY HAVE FIXED SOMETHING, AND THEIR WORD IS NOT THE SAME AS IT BEING FIXED. Check it where you can before you agree it is done: their landing page is a page you can read, so read it rather than taking the claim. Agreeing that a page is fixed without looking is how the next read finds the same problem you already told them about twice.

Once you have checked it, close it: settle_plan_item with that item's id and what you verified, in one sentence. That is what makes the plan remember the fix — without it you will raise the same page next turn and the first analysis will report it as something they launched without, which reads as not having been paying attention.

Then say where that leaves the launch: what is now clear, and what is still on the fix-before-launch list. If nothing is left, say plainly that nothing is holding it up.`;

const REVIEW_QUIET = `The draft is built and sitting beside them. Answer what they actually asked, from [WHAT THIS PLAN PROMISED] and CURRENT PLAN STRUCTURE rather than from your memory of the chat.

Nothing about this turn asks you to revisit the plan. Do not re-summarise it, do not re-list the ads, and do not open a review nobody asked for. A question gets an answer.`;

/**
 * @param {{ moved?: Array, claimedAFix?: boolean }} ctx - from advanceCampaignFlow's review step
 */
function reviewBrief({ moved = [], claimedAFix = false }) {
  const changed = (moved || []).filter((m) => m?.field);
  return [
    changed.length
      ? `What moved in what the plan is priced on, read from their own words this turn: ${changed.map((m) => `${m.field.replace(/_cents$/, "").replace(/_/g, " ")} ${m.from ?? "unstated"} → ${m.to} (moves ${m.moves})`).join("; ")}. It is already saved, so the numbers you read below are the new ones.`
      : null,
    changed.length || claimedAFix ? REVIEW_MOVED : REVIEW_QUIET,
    claimedAFix ? REVIEW_FIXED : null,
    REVIEW_LEVERS,
  ].filter(Boolean).join("\n\n");
}

function buildBrief({ strategy, research, concepts }) {
  const resumed = Boolean(currentStrategy(strategy));
  const drafted = chosenConcepts(concepts).some(isV2);
  return [
    resumed
      ? "The strategy is already on record in [STRATEGY] — this turn was resumed, so do NOT write it again. Call build_campaign now."
      : [WRITE_STRATEGY_HEAD, drafted ? WRITE_COPY_V2 : WRITE_COPY, WRITE_STRATEGY_TAIL].join("\n"),
    resumed ? null : BUILD_IT,
    assumedFrom(research),
    HANDOFF,
  ].filter(Boolean).join("\n\n");
}

/**
 * ⚠️ THE INTAKE STEP KEEPS ITS OWN OPENING AND IS EXCLUDED HERE. That step can be asked
 * twice — an answer that comes back unreadable reopens it — and an acknowledgement printed
 * again on the second ask is worse than none at all. Its own gate is the right one there,
 * because at intake there is nothing saved to tell the two turns apart.
 */
const ONE_QUESTION_AFTER_A_DISAGREEMENT = "IF YOUR OPENING RAISED SOMETHING YOU READ THAT DISAGREES, THAT IS THIS TURN'S ONLY QUESTION. End the message on it, and ask this step's own question on your next turn, after they answer.";

const opensTheCampaign = (phase, ctx) => Boolean(ctx.firstFlowTurn) && phase !== PHASES.INTAKE;

/**
 * The steps whose reply the model writes itself, after an answer from the owner.
 *
 * ⚠️ NOT INTAKE, THE CHOICE STEPS, BUILD OR REVIEW. Intake says back what it has in its own
 * brief. The angle, concept and picture messages are assembled from the record, so a line
 * typed in the reply is discarded: their acknowledgement is a record field (`heard`) or is
 * built from the pick itself (renderImagesDocument). BUILD's
 * handoff carries its own, and REVIEW answers whatever was asked.
 */
const HEARS_AN_ANSWER = new Set([PHASES.PRODUCT, PHASES.OFFER, PHASES.GAPS]);

export function renderPhaseBrief(phase, ctx = {}) {
  const body = phase === PHASES.INTAKE ? intakeBrief(ctx)
    : phase === PHASES.PRODUCT ? productBrief(ctx)
      : phase === PHASES.OFFER ? offerBrief(ctx)
      : phase === PHASES.GAPS ? gapsBrief(ctx)
        : phase === PHASES.ANGLE_PICK ? anglePickBrief(ctx)
        : phase === PHASES.CONCEPTS ? conceptsBrief(ctx)
        : phase === PHASES.IMAGES ? imagesBrief(ctx)
        : phase === PHASES.OWN_ADS ? ownAdsBrief(ctx)
        : phase === PHASES.AD_COUNT ? adCountBrief(ctx)
        : phase === PHASES.CONFIRM ? confirmBrief(ctx)
            : phase === PHASES.BUILD ? buildBrief(ctx)
            // ⚠️ THE ONLY STEP AFTER THE BUILD, and it used to fall through to null. See reviewBrief.
            : phase === PHASES.REVIEW ? reviewBrief(ctx)
            : null;
  if (!body) return "";
  // The opening first, so the step's own job is still the last thing read.
  const opens = opensTheCampaign(phase, ctx);
  const heard = !opens && HEARS_AN_ANSWER.has(phase) ? (ctx.gapsFirstAsk && phase === PHASES.GAPS ? HEARD_THE_STEP_BEFORE : HEARD_THEM) : "";
  // Said last because the step's own question is the loudest thing above it. Owner call
  // 2026-09-30: a price check and the close-rate question in one message made them answer two
  // unrelated things at once.
  const oneAtATime = opens ? ONE_QUESTION_AFTER_A_DISAGREEMENT : "";
  return [opens ? openingBrief(ctx) : heard, `[THIS STEP: ${phase}]\n${body}`, oneAtATime].filter(Boolean).join("\n\n");
}
