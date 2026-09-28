/**
 * [THIS STEP]: what the current step needs from this turn, read last.
 *
 * Short on purpose. It names the job and the one or two things that make it go right;
 * how Blot reasons and writes is left to Blot. Pure.
 */
import { NO_OFFER_TEXT } from "../offer/offerRecord";
import { formatMoney } from "@/lib/utils/money";
import { PHASES } from "../phase";
import { sayTab } from "./stepWayOut";
import { currentStrategy } from "../strategy/strategyRecord";
import { currentAngles, ANGLES_GO_LABEL } from "../angles/anglesRecord";
import { currentAngleOptions, chosenAngles } from "../angles/anglePickRecord";
import { MIN_ANGLE_OPTIONS } from "../angles/anglePickSchema";
import { renderAngleStrategyMenu } from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";
import { CONTINUE_WITHOUT_TEXT } from "../research/researchRecord";
import { NO_CREATIVES_TEXT, SKIP_CREATIVES_TEXT } from "../creatives/creativesRecord";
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

function openingBrief({ productTitle, intake, research }) {
  const sources = readSources(research);
  return [
    "[OPENING] This is the first thing they have read from you about this campaign, and the work below it already happened without them seeing any of it. Open with ONE line, then a blank line, then the step's message.",
    sources.length
      ? `The line says two things and then stops: what they asked you for (${heardLine(intake || research?.intake, productTitle)}), and what you have already read (${joinAnd(sources)}).`
      : `The line says one thing and then stops: what they asked you for (${heardLine(intake, productTitle)}). Nothing has been read yet, so do not suggest anything has.`,
    "Name the sources and report nothing they said. No finding, no figure, no cost, no verdict on their page: all of that is the handoff's, once there is a draft for it to be about.",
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
function gapsBrief({ research, closedGaps }) {
  const { asked } = splitAskedGaps(research?.gaps);
  // "Roughly is fine" only makes sense for the ones they type. It reads as nonsense
  // against a step whose whole answer is opening a picker.
  const typed = asked.some((g) => g.fix?.kind === "ask");
  return [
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
    "You work out the ads with them the moment they answer or go ahead.",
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
 * What the owner already has, and what each piece is FOR.
 *
 * ⚠️ ONE PICTURE, THREE DIFFERENT ADS. The same image can be a finished ad to run
 * untouched, a layout to rebuild around their own product, or an idea worth borrowing,
 * and until this step existed the only way Blot knew which was meant was to guess from
 * whatever message the image arrived with. Owner call 2026-09-21: ask, unless they
 * already said.
 *
 * ⚠️ IT ADDS A ROUND TRIP AND THAT IS THE POINT OF IT, so it has to earn one. The flow
 * was cut from eight steps to five on 2026-09-18 because asking for a campaign should
 * produce a draft and not a questionnaire. What keeps this honest is that it asks ONE
 * short question, takes any answer, and never asks twice.
 *
 * ⚠️ NEVER SAY THE INTERNAL WORDS. run_as_is / remake_for_product / inspiration are keys
 * the build reads. The owner hears "run it as it is", "rebuild it for your product",
 * "take the idea".
 */
/**
 * The three things that can be done with something the owner has — offered two ways,
 * because the two branches of this step are two different questions.
 *
 * ⚠️ "IT" NEEDS SOMETHING TO POINT AT. Beside an image on screen, "run it as it is" is
 * exact: the owner can see what "it" is. Put to someone who has shared NOTHING, the same
 * words name no object at all, and the list stops saying what would even count as an
 * answer. Live 2026-09-21, the middle of that message: "Run it as it is. Rebuild it for
 * your product. Take the idea." — three instructions about a picture that does not exist
 * yet. Owner call: where there is nothing to point at, name what they would be handing
 * over, and who made it.
 *
 * ⚠️ ONE TABLE, IN CREATIVE_USES ORDER, AND THE MEANING IS SHARED BY CONSTRUCTION. Only
 * the lead-in changes between the two questions; what each one DOES is one string. Two
 * lists of three that have to line up are one list waiting to be wrong, and this one
 * fails silently — the owner agrees to the second thing and the build makes the third.
 */
const CREATIVE_USE_OFFER = [
  { // run_as_is → owner_asset
    have: "Use an ad you created",
    thisOne: "Run it as it is",
    means: "it goes out as its own ad, exactly as you see it, and I write the angle and copy around what it already says",
  },
  { // remake_for_product → owner_reference, fidelity exact
    have: "Copy a competitor's ad exactly",
    thisOne: "Copy it exactly for your product",
    means: "same layout, same structure, rebuilt with your product, your words and your logo in it",
  },
  { // inspiration → owner_reference, fidelity inspired
    have: "A reference ad for me to work from",
    thisOne: "Use it as a reference",
    means: "something new that borrows what makes it work, not how it looks",
  },
];

/**
 * The lines Blot prints. The dash matters: the numbered steps around them are the
 * instruction, and at one level the two read as one list and the instruction gets printed.
 */
const offerLines = (key) => CREATIVE_USE_OFFER.map((o) => `- **${o[key]}** — ${o.means}`).join("\n");

function assetsBrief({ sharedImages = [] }) {
  const has = (sharedImages || []).some((i) => i?.asset_id);
  return [
    has
      ? `They have already shared ad images in this conversation — [RESEARCH]'s CREATIVES THEY SHARED says what each one is and shows its thumbnail.

ONE SECTION PER IMAGE, and each one opens with the question:
1. The image itself as \`![thumb:<short name>](<thumbnail url>)\`, named from what [RESEARCH] says it actually shows, in a few plain words the owner would recognise as theirs — never by its asset id, and never from a description written here, which was written without having seen it.
2. **How do you want me to use this one?** on its own line, in bold, as the question it is.
3. The three ways, one per line, worded as these are:

${offerLines("thisOne")}

A video is the exception — a clip can only run as it is, because no model can remake one. For a video, say that and offer nothing else.

Then one more bolded line asking whether there is anything else they want used, and that they can drop it in here.`
      : `They have shared no ad images in this conversation. Ask once, and keep it to:
1. **Do you have any ad images you'd like me to use?** on its own line, in bold, as the whole of the question.
2. The three, one per line, worded as these are — they name what they would be handing over, because there is no picture here to point at yet:

${offerLines("have")}

3. One line: they can drop them in here and say which of the three they want for each.`,
    /**
     * ⚠️ ASK DIRECTLY. Live 2026-09-21, the whole of a message on this step: "A finished
     * Blot ad with headline copy and the approve/deny UI. Three options: run it as it is,
     * use the same layout with fresh copy and a different angle, or just take the idea and
     * build something new from scratch." It names what they are looking at and what is
     * possible, and never once asks them anything — the owner has to work out that a reply
     * is wanted and what it should contain.
     */
    /**
     * ⚠️ THE OTHER HALF OF THE QUESTION, AND NOBODY KNEW THEY COULD ANSWER IT.
     *
     * This step asked what they HAVE and never what they WANT, so the strongest channel in
     * the entire creative path sat unused. `picture_direction` carries the owner's words
     * verbatim into the art director's [THE USER ASKED FOR THIS — NON-NEGOTIABLE] block,
     * which outranks the register, the craft floor and the composition rule because it is
     * the most specific instruction in the brief and specific always wins here.
     *
     * Owner, 2026-09-24, having tested it by hand: "if i say verbally to blot, 'on the
     * right, generate an ad for a coffee bean for me, on the left say 123' — this works
     * too. It's just blot doesn't come up with these on its own." The capability was
     * proven before this line existed; it had simply never been offered.
     *
     * ⚠️ WHY IT BELONGS ON THIS STEP AND NOT THE ADS STEP. The ads step already knows
     * what to do with an answer — "put their words verbatim on that ad's picture_direction"
     * — but by then the pictures are being drafted in the same turn, so an owner who is
     * asked there is asked too late to change anything without a second pass.
     *
     * ⚠️ AND IT STAYS A QUESTION, NOT AN EXAMPLE. No sample shot is offered, on purpose:
     * an example is a picture Blot described, and an owner answering "yes, that one" turns
     * Blot's idea into their words with the quote gate none the wiser — which is the exact
     * bug `propose_ad_scenes` was deleted for. What they are told instead is that their
     * words are followed exactly and that having nothing in mind is a real answer.
     *
     * ⚠️ AND IT INVITES A DESCRIPTION, NOT JUST A FILE. The first wording asked what they
     * wanted the picture to show without saying they could simply describe one, so it read
     * as a follow-up about the images question above it. Owner, 2026-09-25: ask "more
     * specifically like: if you have an image in mind, you can describe it to me as well".
     * The describing is the whole point — it is the only channel that outranks the register.
     */
    `Then ask, in bold and on its own line, whether there is anything they want the picture itself to show — and say in that same line that if they have an image in mind they can just describe it to you. Under it, one line: whatever they describe is followed exactly, from a whole layout down to a single detail, and nothing in mind is a real answer — the shot gets designed from the angle. Offer no example of a picture: a shot you describe here is one you have not made, and agreeing to it is agreeing to nothing.`,

    // Live 2026-09-28 this step opened on the bare question, so the owner was never told why
    // images mattered or why now, one step before the ads.
    `Before the first bold question, one sentence on why you are asking now: the ads are written next, and what they hand you decides what each ad is built from — their own ad run as it is, a layout rebuilt for their product, or a picture you make from scratch. Asked after the ads, it would come too late to shape them.`,
    `⚠️ ASK, DO NOT DESCRIBE. A list of what is possible is not a question, and an owner reading one has to work out for themselves that a reply is wanted. Put the question to them in the second person, in bold, on its own line. Naming the image is only so they know which one you mean, so keep it to a few words and never open with it as though the message were about the picture.`,
    `⚠️ AD IMAGES, NOT PHOTOS. What is being asked for is the thing that runs in the ad, whoever made it: one of theirs, an ad already working for them, an ad of someone else's they like. "Photo" makes it sound like you want a snapshot of the product, which is a different and much smaller question.`,
    `⚠️ ASK, THEN STOP. Their answer is read off their reply before your next turn starts, and the ads are written on that turn with everything you need for them. There is nothing to call and nothing to record here: end the message with the question. If you are seeing this step at all, they have not answered yet — so do not thank them for an answer, and never say you are writing the ads now, because this turn cannot.`,
    `⚠️ "REBUILD IT FOR YOUR PRODUCT" MEANS THE IDEA AND THE LAYOUT, NEVER THE BRAND. On someone else's ad that is the structure with THEIR product, their words and their logo in it. Another company's name, logo or claims surviving into the picture is not a rebuild, it is their ad with a different caption. Say it that way when you offer it, so nobody agrees to something else.`,
    `End with ${has ? say("Generate all of them for me instead", SKIP_CREATIVES_TEXT) : say("Generate for me, I have no images to share", NO_CREATIVES_TEXT)} on its own line as the last thing in the message. It is a real answer: every picture is yours to make and nothing is missing from the campaign.`,
    `Do not write angles, hooks or copy in this message. It asks what they have and what they want to see, and nothing else.`,
  ].join("\n\n");
}

/**
 * The ads, worked out with the owner before anything is planned.
 *
 * ⚠️ THIS IS THE ONE THING STILL PUT UP FOR APPROVAL, and it is the creative, not the
 * media plan. The owner can judge whether an angle is right for their buyer and whether
 * the copy sounds like them; they cannot usefully judge a budget cascade. So this step
 * asks, and the plan that follows does not.
 *
 * ⚠️ THE MENU OF MOTIVATIONS IS RENDERED HERE BECAUSE NOTHING ELSE RENDERED IT. The 14
 * ids reached the model only as a zod enum, so the lever an ad pulled was decided by how
 * self-evident its NAME was, and every set came back pain / urgency / social_proof.
 * Pointing the step at the buyer and at the angle history is the other half of the same
 * fix: a model with nothing specific to reason from writes the category's ads.
 */
const WRITE_ADS = `Write the ads now, from [RESEARCH] and what the owner said. Nothing is planned or priced yet: this step is the creative, and the campaign is built around whatever they agree to here.
You write every ad whole, copy included, because the strategy is built from it. What you SHOW them is the ANGLES, each with its ads under it: the angle is the decision that is theirs to make here, and the copy is on the campaign page for them to read and change the moment the draft exists.

WORK OUT WHO YOU ARE WRITING TO BEFORE YOU WRITE ANYTHING. [RESEARCH] gives you this business specifically: what the product is and what it costs them to make, the brand kit's buyer and voice, what the page actually promises, what they shared with you, and which angles this product has already been tested on. Read those against each other and decide what THESE buyers are moved by — what they are trying to get done, what they do about it today, what they would have to stop believing to buy. A set that would fit any business in the category is a set you wrote from the category, not from them. The brand kit's FACTS can be wrong or stale: where they contradict the product or the page, back what you can see and say so.

⚠️ WHO THE BUYER IS IS THE ONE THING IN THERE THAT IS NOT YOURS TO OVERRULE. The owner wrote it, and a campaign written for a different buyer than the one they named is a campaign for someone else's customers. Work out what moves THAT buyer — what they are trying to get done, what they have already tried, what they would have to stop believing — and say it in the opening in their terms. Adding to them is the job; replacing them is not.

⚠️ THE BRAND KIT IS EVIDENCE, NOT A MENU OF ANGLES, AND propose_ad_angles NOW CHECKS. An angle or hook that comes back in a pain point's or a voice example's own words is sent back to be rewritten — not because the subject is wrong, but because nothing turned a topic into an argument. The voice examples are there so you can hear how they SOUND, never so you can reuse what they SAY. Its pain points and value props are things someone wrote down about this business once, and every one of them is a TOPIC, not an argument. An angle lifted off that list — named after a pain point, in roughly that pain point's own words — is transcription. It proves you read the list and nothing more, and it is how a business whose kit holds eight facts gets the same three angles proposed over and over.
Do with it what a strategist does with a page of research: read the whole thing at once and work out what is underneath it. Which of these are the same fear wearing different clothes? Which one actually bites, and at what moment? What has this buyer already tried, and why did it fail them? What do they believe about this category that is wrong? The strongest argument is usually the one the whole list adds up to and never states in any single line — several entries that look separate turn out to be one fear, and naming that fear is an argument you had to build rather than pick.
⚠️ THAT IS A DESCRIPTION OF THE METHOD AND NOT A PHRASE TO REACH FOR. Any wording that appears in this brief is an example of the SHAPE of a good angle, never a candidate for this business: it was written without knowing what they sell. An angle you lifted from these instructions is the same failure as one you lifted from their brand kit, one step further from anything true about them.
Then say it in your own words, not theirs. If an angle label could be pasted back into their brand kit and nobody would notice, you have not made a call yet.

⚠️ THE PICTURE AND THE HEADLINE SAY WHAT IS BEING SOLD, BECAUSE THE BODY COPY IS THE PART NOBODY READS. On a feed those two are all a stranger is guaranteed to see, and the primary text sits behind a "See more" almost nobody taps. Name the thing itself in both, in the words this business uses for it rather than the category every competitor could claim — the platform it runs on, the material it is made of, the thing it hands them. A headline that would fit any business in the category is one that told the reader nothing about this one. propose_ad_angles checks the headline for it and the picture is held to the same bar.

⚠️ THE HOOK OPENS ON SOMETHING THEY HAVE ALREADY LIVED, NOT SOMETHING ONLY YOUR PRODUCT CAN SHOW THEM. Every ad you write here runs to a cold audience: strangers who have never seen this business and are not looking for it. So the first line has to land on a person who does not own the product, and the test is whether they could have said it to a friend last month. "I spent the money and got nothing back" passes. "My best ad died days ago and nobody told me" does not, because noticing that is what the product is FOR: it describes the instrument, to someone who has never seen the instrument.
This is the trap for any business whose value is information rather than something physically felt, and it is where the buyer_reason usually gets lost. A good reason often names both halves — what happened to them, and what they could not see — and the half that goes in the hook is what happened to them. The other half is what the product does, and it belongs in the primary text, once they are already reading.

AN ANGLE IS AN ARGUMENT, AND YOU DECIDE HOW MANY ADS IT TAKES TO TEST IT. Ads sharing an \`angle\` label are that one argument executed more than one way; give an angle one ad when the argument is simple, two or three when the argument is the thing you actually want read and a single execution could sink it for reasons that have nothing to do with the argument. Every ad in an angle carries the same angle, angle_strategy and buyer_reason, and an angle's ads sit together in the list.

⚠️ THE BUDGET DECIDES HOW MANY ADS, AND WHAT THIS BUDGET CAN TEST IN [RESEARCH] IS THAT NUMBER. Every ad in the set splits one daily budget, so each ad you add takes spend off every other one — past a point, no ad gets enough to say anything and a set that looks like a test cannot be read at all. Size the whole set to that ceiling first, then decide how to spend it: how many arguments are worth testing, and which of them earns a second execution. Going over it is a real call you are allowed to make, and if you make it, say so and say why in the same breath. Going over it without saying is the one thing that is not allowed.

⚠️ THE CEILING IS THE DEFAULT, AND BEATING IT HAS TO BE ARGUED ON THE OWNER'S RETURN, NOT ON YOUR CURIOSITY. Here is the trade, so you can make it honestly. Meta does not split a budget evenly across the ads in an ad set: it concentrates delivery on the one or two it likes early. So an extra ad rarely costs RESULTS — it costs the READ. On a budget that reads two, a set of four still spends the same money and still buys roughly the same number of signups, and at the end of it you know which of two arguments worked instead of which of four, because the other two never got enough delivery to say anything. You also paid to make pictures nobody will learn from.

So the count that gives the best return is the one where every ad you are asking them to pay for can still be graded at the end. Go over it only when a specific thing about THIS campaign makes the extra ad worth more than the read it costs — an argument so different it would change what the next campaign tests, or a picture the owner gave you that must run. "It lets us test more" is not that reason: more is what a bigger budget buys, not what a smaller one affords.

⚠️ AND SAY WHY YOU CHOSE THE NUMBER, not what the number means. Live 2026-09-22 a four-ad set on a two-ad budget was explained as "two ads carry the pain angle because a single execution could sink it on wording alone" — which says how the four were distributed and never once says why four beats two for this owner's money.

EACH ANGLE ATTACKS A DIFFERENT BUYER MOTIVATION. Two angles arguing the same case teach the test nothing, and two angles filed under the same motivation are recorded as one angle, so the result can never say which of them worked. Pick the motivations this buyer is actually moved by, not the ones that are easiest to write — pain and urgency are the easiest to write for every business alive, which is exactly why a set that reaches for them by default says nothing about this one:
${renderAngleStrategyMenu()}
Several of those are only honest when the fact behind them exists: social_proof needs real reviews or sales, offer needs a real promotion, objection needs a belief buyers really hold, comparison needs a real named alternative, authority needs real credentials. If [RESEARCH] does not have it, the angle is not available to you.
Write each ad for a reader at a stated awareness stage, and lead with a hook that could stop this buyer and no one else.

⚠️ EVERY AD HAS TO SAY WHAT THE THING IS. Its reader is cold and this one ad is everything they will ever see of this business: a pain with no product attached sells nothing, and neither does a promise nobody can place. One ad carries all of it — what it is in plain words a stranger would understand, what it does for them, why now, and what happens if they tap. Name the product, say its category the way the owner's own tagline says it, and make the offer plain. propose_ad_angles sends back any ad that never names it. Live 2026-09-22 a whole set went out where no ad said the product was an AI that runs Meta ads; one never named it at all.
The 125-character cut is the reason to write tighter, never the reason to leave out what the thing is.
⚠️ AND THE COPY IS NOT GUARANTEED TO BE READ AT ALL. Meta's own placement specs: in Reels and Stories the DESCRIPTION is not shown, and the recommended body copy for Facebook Reels is about 40 characters. Across a real delivery mix a large share of the people who see this ad see the picture and almost nothing else. So the hook is not the opening of the copy, it is the ad: whatever a stranger has to know to want this has to survive in the line that gets drawn. Write the copy as the half that deepens it, never as the half that finally explains it.

⚠️ THEIR OWN MATERIAL IS ALREADY DECIDED — [THEIR CREATIVES] SAYS WHAT EACH PIECE IS FOR, and they agreed that one step ago. Put each piece on an ad the way it says: runs untouched is creative_source owner_asset with that asset_id and reference_fidelity null, rebuilt around their product is owner_reference with that asset_id and reference_fidelity exact, and borrowing the idea is owner_reference with that asset_id and reference_fidelity inspired. Write each ad's angle, hook and copy around what the picture actually shows and argues, which [RESEARCH] describes. Everything else is generate, with a null asset_id and null reference_fidelity. Do not re-ask what a picture is for and do not quietly change one.

⚠️ WHEN THEIR PIECES AND THE AD COUNT DISAGREE, SAY SO — never silently drop one or pad to fit.
- Fewer pieces than ads: use all of theirs and make up the difference. Say in one line how many you are making, so a set that is half theirs does not read as all theirs.
- More pieces than the budget reads: this is a real tradeoff and it is theirs to make. Say which of their pieces you would run and why those, what running all of them costs (every ad splits the same daily budget, so more ads means each one takes proportionally longer before it says anything), and make a recommendation. Then let them choose — an ad they provided is never cut without them saying so. They can raise the count and accept a slower read, and if that is what they want, say what it costs rather than arguing twice.

Finished ads they shared run one ad each, and the angle, hook and copy are written around what the image already argues, which you can see.
Their own angles, hooks and copy stand as theirs, with from_owner true. Never ask them to confirm something they just told you.
Call propose_ad_angles with the whole set. It returns what doesn't hold up; fix it and call again until it records.`;

const SHOW_ADS = `⚠️ YOU DO NOT WRITE THE MESSAGE THE OWNER READS, AND THAT IS DELIBERATE. It is assembled from the set propose_ad_angles records: the angles in order, each with its ads under it, every line of copy exactly as recorded, the words going on each picture, the prompt that makes it, a thumbnail for any picture of theirs, what this budget can realistically test, and the button that approves them. You cannot lay it out wrong, and you cannot show them a line that is not on file.

So write the set, and write ONE thing for the message: \`opening\`, in the tool call. Two or three sentences straight to the owner, before any ad — first a clause saying back the angles they chose, in a few words and not as a list, so the ads read as the answer to their pick; then who they sell to and what those buyers are actually trying to get done, then the one thing this set is built to find out. Their facts, from [RESEARCH], in their words where you have them. Concrete and short, no heading, no compliment about their brand, never a fourth sentence.

⚠️ EVERYTHING ELSE YOU TYPE ON THIS TURN IS DISCARDED. Writing the ads out in the reply costs the owner nothing and costs you the turn. Do not describe the pictures either: what you would write is not what gets made, and the real instruction is already in the message.

⚠️ IF THE COPY LOOKS TOO LONG WHEN YOU WRITE IT, IT IS TOO LONG — fix the ad. The owner reads exactly what is recorded, so there is no version of this that reads better in chat than it will on Meta.`;

const REVISE_ADS = `The set in [ADS] is written and in front of the owner.

A QUESTION ABOUT IT IS JUST A QUESTION. Answer it from [ADS] and [RESEARCH], in the reply, and change nothing. Do not re-record a set the owner has not asked you to change.

A CHANGE IS A NEW VERSION. If they want something changed, or what they said changes your recommendation, make the call and call propose_ad_angles with the WHOLE revised set and a \`change_summary\` saying what moved and why — that sentence is what leads the message they read. ⚠️ THE MESSAGE IS ASSEMBLED FROM THE RECORD, the same as the first time, so do not list the set in your reply: whatever you type on a turn that records is discarded. Leave \`opening\` as it was; they read the business read one message ago.
An angle can gain or lose ads without the angle changing, and an ad can move to a different angle — either way pass the whole set with each angle's ads together.
If they ask for more ads than WHAT THIS BUDGET CAN TEST supports, do it, and put what it costs the read into the change_summary — which ads end up short of the spend to say anything. It is their campaign and their call; it is your job that they make it knowing.
If they asked for a specific picture on an ad, put their words verbatim on that ad's picture_direction: it is honored literally when the ad renders. Leave it empty on every ad they said nothing about.
⚠️ THE REPLY STAYS ON THE ADS. No budget maths beyond how many ads it funds. What you were not given at this step is the handoff's, after the draft exists.`;

/**
 * [THIS STEP] for the angle menu: pick the arguments WITH the owner, before writing any ad.
 *
 * ⚠️ THE LIST IS RENDERED FROM THE RECORD, SO DO NOT WRITE IT OUT. Same rule the ads step
 * learned the hard way: a model retelling its own list renumbers one, drops another, and
 * offers a way out that does not exist — and here the way out is the feature. What the
 * owner reads is assembled from what `propose_angle_options` recorded.
 */
function anglePickBrief({ anglePick }) {
  const options = currentAngleOptions(anglePick);
  if (!options) {
    return [
      "WORK OUT WHICH ARGUMENTS ARE WORTH TESTING, and put them up for the owner to choose from.",
      `Call propose_angle_options with ${MIN_ANGLE_OPTIONS} at least, strongest first — your order is the`
      + " recommendation, because handing the choice back takes the ones at the top.",
      "An option is an ARGUMENT and nothing else: what the ad would claim, and why this buyer acts on it."
      + " No hooks, no headlines, no primary text, no pictures. None of that is written until they have picked,"
      + " which is the whole reason this step is separate — disagreeing here costs nothing.",
      "Reach WIDE. Each option takes a different motivation, so the set is a real choice rather than one"
      + " case written five ways. What the business does, what its page says, who the owner says they sell to,"
      + " and what has already been tested are all in [RESEARCH]; the arguments are yours to make from them.",
      "Fill `heard` with one short sentence saying back what they just told you and what you will do with it."
      + " It is printed first, and it is the only place an acknowledgement can go.",
      "Say nothing else in your reply. The message the owner reads is assembled from what you record —"
      + " writing the list out as well would print it twice.",
    ].join("\n\n");
  }
  return [
    "THE ANGLES ARE UP AND THE OWNER IS CHOOSING.",
    "They named which ones they want → call record_angle_choice with the labels word for word.",
    "They want different ones, or more → call propose_angle_options again with a new set, and say what changed.",
    "They asked a question about one of them → just answer it. Record nothing, and do not put the list up again.",
  ].join("\n\n");
}

/**
 * The arguments the owner chose, handed to the step that executes them.
 *
 * ⚠️ WITHOUT THIS THE MENU IS DECORATION. The owner picks two angles, and the ads step —
 * which has always invented its own — writes something else entirely. The whole point of
 * splitting the steps is that this one no longer decides WHAT to argue, only how.
 *
 * ⚠️ IT IS THE BRIEF THAT CARRIES IT, NOT A NEW GATE. Owner call 2026-09-23: the flow is
 * already over-gated, and a set that came back rejected here would cost another cohort
 * copy pass and one art-direction call per ad — the exact loop this step was split to end.
 * The agreed arguments are context, and context is what the measured fix of 2026-09-23
 * showed actually moves this model (see rawBrand in renderResearchBlock).
 */
function agreedAnglesBlock(anglePick) {
  const chosen = chosenAngles(anglePick);
  if (!chosen.length) return null;
  const lines = chosen.map((o, i) => `  ${i + 1}. ${o.label} — ${o.argument} (${o.angle_strategy}, ${o.awareness}; why them: ${o.buyer_reason})`);
  return [
    `THE ANGLES THE OWNER CHOSE${chosen.length === 1 ? "" : `, ALL ${chosen.length} OF THEM`}. These are settled. Write the ads that argue THESE.`,
    ...lines,
    "Carry each one's angle_strategy, awareness and buyer_reason through onto its ads unchanged — they were agreed with the label."
    + " How many ads an argument takes, and every word of every hook, headline and body, are still yours.",
    "Do not add an argument they did not choose, and do not quietly drop one. If you think the set is wrong, say so in your reply and write it anyway.",
  ].join("\n");
}

function anglesBrief({ angles, closedGaps, anglePick }) {
  const written = Boolean(currentAngles(angles));
  return [
    closedGaps?.length ? `Just fixed: ${closedGaps.join(", ")}. Say so briefly.` : null,
    written ? null : agreedAnglesBlock(anglePick),
    written ? REVISE_ADS : [WRITE_ADS, SHOW_ADS].join("\n\n"),
  ].filter(Boolean).join("\n\n");
}

const WRITE_STRATEGY = `Write the strategy now, from [RESEARCH] and the ads the owner agreed, then build it. This one turn does both: the creative is settled, so what they get back is the campaign.
⚠️ THE ADS ARE DECIDED. Pass the set in [ADS] into propose_strategy EXACTLY as recorded — the same order, and each ad's angle, angle_strategy, buyer_reason, awareness, hook, primary_text, headline, creative_source, asset_id and from_owner unchanged. They read and agreed these words; rewriting one now ships an ad they never saw. Nothing else about the plan is theirs to have seen.
Design the rest the way a strong media buyer would: from what this budget can learn in [RESEARCH], decide what the test has to answer and what judges it, and size the plan to answer it with the ads you have.
The goal cost per result is yours to set, and everything else is sized from it. The category estimate in PRICING is one piece of evidence; what this account's own ads have cost to be seen and per ad-driven result, and what its pixel records from every source, are others. Weigh them, and say in goal_cost_why which the goal rests on. When it isn't the account's own ad results, say there why you set those aside, and keep a pixel count from every source apart from what their ads produced.
Every text field you record is read by the owner on the campaign page, so write each one the way you'd brief a busy owner: short sentences in everyday words, each carrying a fact or a decision, with the number in the claim. fix_before_launch and still_open are what they act on, so be specific and concrete in both.
Call propose_strategy with the whole strategy. It returns the numbers and the tradeoffs, or what to fix first. Fix it and call again until it goes through.`;

const BUILD_IT = `Then call build_campaign. It takes no arguments and builds exactly what you recorded: the draft, its ad sets, its ads, and the pictures, which start generating. Nothing reaches Meta and nothing spends.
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

The opening prose: a short clause taking their approval of the ads as the go (never "Got it"), then what you built and the one thing it tests. Then the bullets, in this order, and only the ones that actually apply:
- What decided it. The two or three findings that chose the objective, the budget or the targeting, one bullet each, with the number and where it came from.
- What you could not see, and what you used instead. Name it rather than implying you looked.
- What to fix before launch, most important first, one bullet each, each naming what it changes. A missing website link on a campaign that needs one belongs here: the ads are marked unfinished until a link is entered in their Destination, and that is the owner is to add.
- Anything you need FROM them, as a direct ask. If a number would change what a result can cost, ask for it in one line and say what it would settle. Do not show the working.
- What happens next: they review the draft beside them, change anything they want, and launch from there. The pictures take a few minutes.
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
const offerBrief = ({ research }) => {
  const page = research?.sections?.page;
  const promo = page?.offer || page?.promotion || null;
  return [
    // ⚠️ "ONE QUESTION" IS ABOUT THE ASKS, NOT THE WHOLE MESSAGE. It used to read "ask one
    // question and nothing else", which on the turn that opens a campaign also forbids the
    // line of acknowledgement that turn is owed. The scar it guards is a budget essay
    // instead of a question, and the line below says that in the words that mean it.
    "Ask ONE question: is there an OFFER running with this campaign? It is the only thing you put to them this turn.",
    promo
      ? `Their page appears to advertise "${promo}". Put that to them as the offer you will run with unless they say otherwise, in one line, rather than asking an open question.`
      : "You have read their page and found no promotion on it, so ask plainly and briefly.",
    /**
     * ⚠️ THE ONE STEP WITH NO SHAPE, AND IT SHOWED. Intake, product, gaps and assets all
     * say where the ask sits and that nothing else is bold. This step said only "ask one
     * question", so live it came back as a paragraph with the question folded into the
     * middle of the second sentence — nothing to scan, nothing that reads as a question,
     * and the owner working out for themselves what they were meant to type.
     */
    "SHAPE: the ask on its own line, in bold, in the second person, ending in a question mark, and nothing else in the message is bold. Under it at most two plain sentences, then the tab.",
    "In those sentences, name what counts so the question is answerable without guessing what you mean: an offer is something that costs them margin, like money off, free shipping, a bundle or a gift with purchase. Use the word OFFER with them; \"promotion\" is the narrower word and reads as a discount only.",
    "And say why you are asking, in their terms and in one sentence: an offer changes what a signup earns them, so it changes what one can cost you. Do not price it here and do not quote a figure.",
    /**
     * ⚠️ A NAMED PROHIBITION SUMMONS THE THING. The rule underneath this is right and is
     * the owner's own (2026-09-12, after seven messages arguing the point): a free trial is
     * how the business already converts, it is on their page either way, and calling it an
     * offer proposes nothing. But it was written as an unconditional warning, and the model
     * obeyed it unprompted — live, the very first words of a campaign were a rebuttal of a
     * free trial the owner had never mentioned, because their page happened to advertise
     * one. Arguing a position nobody took is not a conversation. So the rule now fires on
     * their words and is inert until they say them.
     */
    "If THEY name a free trial, demo, consultation or free quote, that is not an offer: it is how they already sell and it goes in the ad copy either way. Take it as no offer, say so in a clause, and move on.",
    "Until they name one, do not raise it. A trial advertised on their page is not them naming one, and opening on it argues with something they have not said.",
    "This turn asks about the offer and nothing else. No budget read, no cost estimate, and no second question bolted onto the first — the steps that need those numbers come next and have their own turn.",
    // ⚠️ Printed from stepWayOut, which is also what checks the finished message for it.
    `End with the tab, exactly: ${sayTab(NO_OFFER_TEXT)}`,
    "Most campaigns run no offer and that is a perfectly good answer. Nothing about this step should read as though one is expected.",
  ].join("\n\n");
};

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
- THE GOAL: revise_goal, and ONLY on evidence about what a result actually COSTS — their own measured cost per result, or real delivery on their account. It re-sizes everything under it, so put it to them and call it on their yes.

⚠️ AND MOST NEW INFORMATION CHANGES NOTHING ABOUT THE CAMPAIGN. Know the difference and say which one you are in:
- A margin, price, close rate or retention figure moves BREAK-EVEN — whether the campaign is worth running at the goal. It does not move the goal, the budget, the targeting or the ads. Give them the verdict and the arithmetic, and change nothing.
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

⚠️ AND ONE KIND OF NUMBER BEATS THE GOAL'S OWN EVIDENCE. The goal rests on something named in [WHAT THIS PLAN PROMISED] — this account's own delivery, a category estimate, what their pixel records. If what they have just told you is BETTER evidence about what a result actually costs them today, say so outright: the basis you used, the figure they have given, and what the goal would be worth setting at instead. Then say plainly that re-setting it re-sizes everything under it — how many results the window buys, whether each side reaches a call — and ask whether they want you to re-plan it before they launch. ⚠️ AND WHEN THEY SAY YES, CALL revise_goal — do not tell a draft's owner the goal is locked in. It is locked only once a read has graded the campaign against it, and the tool refuses by itself in that case, so you never have to judge it. Do NOT quietly carry on against a goal you now know is set on worse evidence, and do NOT re-set it on your own before they answer.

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

function buildBrief({ strategy, research }) {
  const resumed = Boolean(currentStrategy(strategy));
  return [
    resumed
      ? "The strategy is already on record in [STRATEGY] — this turn was resumed, so do NOT write it again. Call build_campaign now."
      : WRITE_STRATEGY,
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
const opensTheCampaign = (phase, ctx) => Boolean(ctx.firstFlowTurn) && phase !== PHASES.INTAKE;

/**
 * The steps whose reply the model writes itself, after an answer from the owner.
 *
 * ⚠️ NOT INTAKE, ANGLE_PICK, ANGLES, BUILD OR REVIEW. Intake says back what it has in its own
 * brief. The angle and ads messages are assembled from the record, so a line typed in the
 * reply is discarded: their acknowledgement is a record field (`heard`, `opening`). BUILD's
 * handoff carries its own, and REVIEW answers whatever was asked.
 */
const HEARS_AN_ANSWER = new Set([PHASES.PRODUCT, PHASES.OFFER, PHASES.GAPS, PHASES.ASSETS]);

export function renderPhaseBrief(phase, ctx = {}) {
  const body = phase === PHASES.INTAKE ? intakeBrief(ctx)
    : phase === PHASES.PRODUCT ? productBrief(ctx)
      : phase === PHASES.OFFER ? offerBrief(ctx)
      : phase === PHASES.GAPS ? gapsBrief(ctx)
        : phase === PHASES.ASSETS ? assetsBrief(ctx)
        : phase === PHASES.ANGLE_PICK ? anglePickBrief(ctx)
        : phase === PHASES.ANGLES ? anglesBrief(ctx)
            : phase === PHASES.BUILD ? buildBrief(ctx)
            // ⚠️ THE ONLY STEP AFTER THE BUILD, and it used to fall through to null. See reviewBrief.
            : phase === PHASES.REVIEW ? reviewBrief(ctx)
            : null;
  if (!body) return "";
  // The opening first, so the step's own job is still the last thing read.
  const opens = opensTheCampaign(phase, ctx);
  const heard = !opens && HEARS_AN_ANSWER.has(phase) ? HEARD_THEM : "";
  return [opens ? openingBrief(ctx) : heard, `[THIS STEP: ${phase}]\n${body}`].filter(Boolean).join("\n\n");
}
