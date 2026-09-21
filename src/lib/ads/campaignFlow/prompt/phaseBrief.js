/**
 * [THIS STEP]: what the current step needs from this turn, read last.
 *
 * Short on purpose. It names the job and the one or two things that make it go right;
 * how Blot reasons and writes is left to Blot. Pure.
 */
import { formatMoney } from "@/lib/utils/money";
import { PHASES } from "../phase";
import { currentStrategy } from "../strategy/strategyRecord";
import { currentAngles, ANGLES_GO_LABEL } from "../angles/anglesRecord";
import { CONTINUE_WITHOUT_TEXT } from "../research/researchRecord";
import { splitAskedGaps } from "../research/gaps";

const say = (label, text) => `[${label}](/action/say?text=${encodeURIComponent(text)})`;

/**
 * The opening: the first thing anyone reads about the campaign they just asked for.
 *
 * ⚠️ IT IS A QUESTION, NOT A BRIEFING. Two dogfood passes bracketed the right answer. One
 * line of bare questions told the owner nothing about what they had started; the fix
 * overcorrected into a tour ("Here's how it goes: you give me a budget, I read your
 * product, then we work out the ads, then I build the draft. Nothing reaches Meta...") —
 * which is a product explaining itself to someone who has already decided to use it.
 * What is wanted is one line of acknowledgement and then the ask.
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

function intakeBrief({ productTitle, productType, intake }) {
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
    `Ask for ${needed.join(", and ")}. One question, answerable in a sentence.`,
    needsGoal && kind
      ? `For the goal, say what you can see ${productTitle || "this"} is (${kind.is}) and give the results that apply to one: ${kind.examples}. Naming what they sell is what makes it a conversation rather than a form, so do it in the same breath as the question, not as a separate observation.`
      : needsGoal
        ? "For the goal, name two or three plain results they might want more of so it is answerable without knowing Meta's objectives. Draw them from what this product actually is, never a generic list."
        : null,
    // ⚠️ GUIDANCE, NOT COPY. This line used to read `"You pick" is a real answer to budget
    // or goal.` and Blot printed it word for word at the end of the message. Say what to DO
    // with the answer, never something that reads as a sentence worth passing on.
    "Handing either one to you is a real answer, so if they do, take it and carry on. Never offer it: an owner told they can skip the question reads it as you not needing them.",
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
    "Write one short message. Ask for them straight: you need these product details to price the campaign. Then one line per detail, saying what you do with it and what it decides.",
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
  return [
    closedGaps?.length ? `Just fixed: ${closedGaps.join(", ")}. Say so briefly.` : null,
    "Research is done. These are the only things still missing that would change what you build:",
    ...asked.map(gapLine),
    "Write one short message: each one with its fix and why it matters, said as what it changes for THEM — what a lead can cost, what a customer is worth, what you'd otherwise have to assume. A number they type in chat is saved on its own. Nothing else is asked: everything else you found goes in the handoff at the end, not here.",
    "⚠️ A COST YOU QUOTE HERE IS THE FIRST NUMBER THEY HAVE EVER SEEN YOU PUT ON THEIR BUSINESS, so it cannot arrive bare. [RESEARCH] gives each projected cost as a sentence that already says where it came from and how much to trust it. Use that sentence, don't lift the figure out of it. A number with no origin reads as invented, and the owner is right to read it that way.",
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
 * The ads, worked out with the owner before anything is planned.
 *
 * ⚠️ THIS IS THE ONE THING STILL PUT UP FOR APPROVAL, and it is the creative, not the
 * media plan. The owner can judge whether an angle is right for their buyer and whether
 * the copy sounds like them; they cannot usefully judge a budget cascade. So this step
 * asks, and the plan that follows does not.
 */
const WRITE_ADS = `Write the ads now, from [RESEARCH] and what the owner said. Nothing is planned or priced yet: this step is the creative, and the campaign is built around whatever they agree to here.
You write every ad whole, copy included, because the strategy is built from it. What you SHOW them is the angles alone: that is the decision that is theirs to make here, and the copy is on the campaign page for them to read and change the moment the draft exists.
Design the set the way a strong creative strategist would: each ad attacks a DIFFERENT buyer motivation, is written for a reader at a stated awareness stage, and leads with a hook that could stop this buyer specifically. Two ads arguing the same case teach the test nothing.
Finished ads they shared run as they are: one ad each, creative_source owner_asset with that image's asset_id, and the angle, hook and copy written around what the image already argues, which you can see. An image they shared that is not a finished ad is owner_reference. Everything else is generate.
Their own angles, hooks and copy stand as theirs, with from_owner true. Never ask them to confirm something they just told you.
Call propose_ad_angles with the whole set. It returns what doesn't hold up; fix it and call again until it records.`;

const SHOW_ADS = `Then put the ANGLES to the owner in the reply, and only the angles. One short block per ad, in order: what it argues and who it is for, then its hook line. That is the whole message.
⚠️ NOT IN THIS MESSAGE: the primary text or the headline. You have written them and they are on file, and the owner reads them on the campaign page. Nor the budget, which they told you and which has nothing to do with whether an angle is right. [RESEARCH] is the creative half on purpose: the costs, the account and the page's own problems are not in front of you here, and they are not missing, they are the handoff's.
Show \`![thumb:<short name>](<thumbnail url>)\` ONLY for an ad running an image they shared with you, taking the url from [RESEARCH]. An ad whose picture you are making needs no thumbnail and no description of the shot: what you would write is not what gets made, so it would collect agreement for an ad that will not exist.
Ask what they would change, in one line. They can rewrite a hook, swap an angle, cut one, or tell you what a picture should show.
End with [${ANGLES_GO_LABEL}](/action/go) on its own line as the last thing in the message.`;

const REVISE_ADS = `The set in [ADS] is written and in front of the owner. Do NOT write it again.
Answer questions about it from [ADS] and [RESEARCH]. If they want something changed, or what they said changes your recommendation, make the call and call propose_ad_angles with the WHOLE revised set and a change_summary, then say what changed about those angles rather than listing the set again.
The reply stays on the angles, same as the message that put them up: no primary text, no headline, and nothing about the budget. What you were not given at this step is the handoff's, after the draft exists.
If they asked for a specific picture on an ad, put their words verbatim on that ad's picture_direction: it is honored literally when the ad renders. Leave it empty on every ad they said nothing about.
End every reply with [${ANGLES_GO_LABEL}](/action/go) on its own line, so they can approve whenever they're ready.`;

function anglesBrief({ angles, closedGaps }) {
  const written = Boolean(currentAngles(angles));
  return [
    closedGaps?.length ? `Just fixed: ${closedGaps.join(", ")}. Say so briefly.` : null,
    written ? REVISE_ADS : [WRITE_ADS, SHOW_ADS].join("\n\n"),
  ].filter(Boolean).join("\n\n");
}

const WRITE_STRATEGY = `Write the strategy now, from [RESEARCH] and the ads the owner agreed, then build it. This one turn does both: the creative is settled, so what they get back is the campaign.
⚠️ THE ADS ARE DECIDED. Pass the set in [ADS] into propose_strategy EXACTLY as recorded — the same order, and each ad's angle, angle_strategy, buyer_reason, awareness, hook, primary_text, headline, creative_source, asset_id and from_owner unchanged. They read and agreed these words; rewriting one now ships an ad they never saw. Nothing else about the plan is theirs to have seen.
Design the rest the way a strong media buyer would: from what this budget can learn in [RESEARCH], decide what the test has to answer and what judges it, and size the plan to answer it with the ads you have.
The goal cost per result is yours to set, and everything else is sized from it. The category estimate in PRICING is one piece of evidence; what this account's own ads have cost to be seen and per ad-driven result, and what its pixel records from every source, are others. Weigh them, and say in goal_cost_why which the goal rests on. When it isn't the account's own ad results, say there why you set those aside, and keep a pixel count from every source apart from what their ads produced.
Every text field you record is read by the owner on the campaign page, so write each one the way you'd brief a busy owner: short sentences in everyday words, each carrying a fact or a decision, with the number in the claim. fix_before_launch and still_open are what they act on, so be specific and concrete in both.
Call propose_strategy with the whole strategy. It returns the numbers and the tradeoffs, or what to fix first. Fix it and call again until it goes through.`;

const BUILD_IT = `Then call build_campaign. It takes no arguments and builds exactly what you recorded: the draft, its ad sets, its ads, and the pictures, which start generating. Nothing reaches Meta and nothing spends.`;

/**
 * The reply that replaces three steps.
 *
 * ⚠️ THIS IS THE WHOLE OF WHAT THE OWNER IS TOLD, so it carries what the removed steps
 * used to surface: the destination call nobody was asked to make, the questions nobody
 * was asked, and what has to be fixed before this can launch. It is not a summary of the
 * strategy — the campaign page beside it renders that in full, and repeating it is the
 * wall of text the document replaced.
 */
const HANDOFF = `When build_campaign returns, hand it over in one message. The campaign page is open beside them showing the plan in full, so do NOT restate the strategy, list the ads, or repeat the numbers section by section.
Write what only you can tell them, in this order and no longer than it needs to be:
- What you built and the one thing it tests, in a line or two. The ads are theirs already, so do not re-list them.
- The two or three things you found that decided it, each with the number and where it came from.
- What you had to assume, and what you did instead of knowing. Name what you could not see rather than implying you looked.
- What to fix before it launches, most important first, each with what it changes. A missing website link on a campaign that needs one belongs here: the draft is built, the ads are marked unfinished until a link is entered in their Destination, and that is the owner's to add.
- What happens next: they review the draft on the campaign page, change anything they want, and launch it from there. The pictures take a few minutes.
⚠️ THIS IS WHERE EVERYTHING YOU HELD BACK GOES. The page read, the budget maths, the benchmarks, the pixel, any recommendation worth making — none of it belonged in the questions or the angles, and all of it belongs here, now that there is a draft for it to be about.
Say it as one person telling another what they did, not as a report with headings for every part.`;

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

export function renderPhaseBrief(phase, ctx = {}) {
  const body = phase === PHASES.INTAKE ? intakeBrief(ctx)
    : phase === PHASES.PRODUCT ? productBrief(ctx)
      : phase === PHASES.GAPS ? gapsBrief(ctx)
        : phase === PHASES.ANGLES ? anglesBrief(ctx)
          : phase === PHASES.BUILD ? buildBrief(ctx)
            : null;
  return body ? `[THIS STEP: ${phase}]\n${body}` : "";
}
