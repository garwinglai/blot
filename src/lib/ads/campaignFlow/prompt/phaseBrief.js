/**
 * [THIS STEP]: what the current step needs from this turn, read last.
 *
 * Short on purpose. It names the job and the one or two things that make it go right;
 * how Blot reasons and writes is left to Blot. Pure.
 */
import { formatMoney } from "@/lib/utils/money";
import { adLabelList } from "@/lib/ads/creative/adNumbering";
import { PHASES, adsNeedingCreative, agreeButtonLabel } from "../phase";
import { currentStrategy } from "../strategy/strategyRecord";
import { CONTINUE_WITHOUT_TEXT } from "../research/researchRecord";
import { destinationQuestion } from "../research/gaps";
import {
  ADS_MARKER, WATCH_PLAN_MARKER, SUMMARY_MARKER, GOAL_COST_MARKER, BUDGET_MARKER, TEST_MARKER, BUYER_MARKER, SETTINGS_MARKER, NEXT_STEPS_MARKER,
} from "./strategyDoc";

const say = (label, text) => `[${label}](/action/say?text=${encodeURIComponent(text)})`;
const SCENES_GO_BUTTON = "[Approve and continue to campaign draft](/action/go)";

function intakeBrief({ productTitle, intake }) {
  const i = intake || {};
  const known = [
    i.daily_budget_cents ? `a daily budget of ${formatMoney(i.daily_budget_cents, i.currency || "USD")}` : i.budget_deferred ? "that you pick the budget" : null,
    i.goal ? `that they want ${i.goal}` : i.goal_deferred ? "that you pick the goal" : null,
  ].filter(Boolean);
  const needed = [
    !productTitle && "which product (typing `@` picks one)",
    !(i.daily_budget_cents || i.budget_deferred) && "what they can spend a day, week or month",
    !(i.goal || i.goal_deferred || i.objective) && "what they want more of from it",
  ].filter(Boolean);
  return [
    `They want a campaign${productTitle ? ` for ${productTitle}` : ""}.${known.length ? ` They've said ${known.join(" and ")}.` : ""}`,
    `Ask for ${needed.join(", and ")} in one short message. "You pick" is a real answer to budget or goal.`,
    "Don't research, price or plan yet. Everything is read the moment they answer.",
  ].join("\n");
}

function gapLine(g) {
  const fix = g.fix?.kind === "panel" ? `button: [${g.fix.label}](${g.fix.href})`
    : g.fix?.kind === "picker" ? "a picker card appears under your message"
      : "a question they answer in chat";
  return `- ${g.label}: ${g.why}. Fix: ${fix}.`;
}

const joinAnd = (items) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : items[0] || "");
const button = (o) => (o.href ? `[${o.label}](${o.href})` : say(o.label, o.text));

/**
 * One button opens the product for everything added there, named by what gets added
 * ("Add product price and website link"), since it is one panel however many details.
 */
function productButton(gaps) {
  const onProduct = gaps.map((g) => g.fix).filter((f) => f?.href?.startsWith("/panel/products"));
  const fields = [...new Set(onProduct.map((f) => f.field).filter(Boolean))];
  return onProduct.length ? `[Add product ${joinAnd(fields)}](${onProduct[0].href})` : null;
}

function productBrief({ productCheck, closedGaps }) {
  const gaps = productCheck?.gaps || [];
  const onProduct = productButton(gaps);
  return [
    closedGaps?.length ? `Just fixed: ${closedGaps.join(", ")}. Say so briefly.` : null,
    "Before researching, these product details are missing:",
    ...gaps.map((g) => `- ${g.label}: ${g.why}. Fix: ${g.fix?.kind === "panel" ? "added on the product" : "a question they answer in chat"}.`),
    "Write one short message. Ask for them straight: you need these product details, and they're added on the product panel the button opens. Then one line per detail, saying what you do with it and what it decides. Ask only for these: nothing has been researched yet, and every other question comes after.",
    onProduct ? "Above the buttons, on its own line, one sentence telling them what to do: save it, then tell you they're good to go. Nothing about why you need telling." : null,
    `End with these buttons, each on its own line, as the last thing in the message: ${[onProduct, say("Continue without these", CONTINUE_WITHOUT_TEXT)].filter(Boolean).join(" ")}`,
  ].filter(Boolean).join("\n");
}

function destinationBrief({ research, closedGaps }) {
  const q = destinationQuestion(research?.sections);
  const addsLink = q.options.some((o) => o.href);
  return [
    closedGaps?.length ? `Just fixed: ${closedGaps.join(", ")}. Say so briefly.` : null,
    `Research is done. One decision comes before the other questions: ${q.label.toLowerCase()}. ${q.why}.`,
    "Write one short message about just this: lay out both sides for this business from [RESEARCH] and let them choose. Don't ask anything else yet.",
    addsLink ? "If they add the link, one sentence above the buttons telling them what to do: save it, then tell you they're good to go." : null,
    `End with these buttons, each on its own line, as the last thing in the message: ${q.options.map(button).join(" ")}`,
  ].filter(Boolean).join("\n");
}

function gapsBrief({ research, closedGaps, wentAheadOn }) {
  return [
    closedGaps?.length ? `Just fixed: ${closedGaps.join(", ")}. Say so briefly.` : null,
    "Research is done. These are missing and would change the plan:",
    ...research.gaps.map(gapLine),
    "Write one message: each missing item with its fix and why it matters, said as what it changes for them (what a lead can cost, what a customer is worth). What you found goes in the strategy, not here. Answers typed in chat are saved on their own.",
    `End with ${say("Continue without these", CONTINUE_WITHOUT_TEXT)} on its own line as the last thing in the message.`,
    "This message is the questions alone. The strategy is written once they answer or go ahead on these, when it can be recorded.",
  ].filter(Boolean).join("\n");
}

const BLUEPRINT = `Write the strategy now, from [RESEARCH] and what the owner said.
Design it the way a strong media buyer would: from what this budget can learn in [RESEARCH], decide what the test has to answer and what judges it, then size the ads to answer it.
The goal cost per result is yours to set, and everything else is sized from it. The category estimate in PRICING is one piece of evidence; what this account's own ads have cost to be seen and per ad-driven result, and what its pixel records from every source, are others. Weigh them, and say in goal_cost_why which the goal rests on. When it isn't the account's own ad results, say there why you set those aside, and keep a pixel count from every source apart from what their ads produced.
Every text field you record is shown to the owner as written, so write each one the way you'd brief a busy owner: short sentences, everyday words, the number in the claim.
First call propose_strategy with the whole strategy. It returns the numbers and the tradeoffs, or what to fix first. Fix it and call again until it goes through.
Then write the strategy for the owner as a document, in exactly this order. Each marker goes on its own line and is replaced with that section, its heading included, drawn from what you recorded. So leave out those headings and never retype what a section shows.
1. One or two sentences: what this campaign is and the one thing it tests.
2. ${SUMMARY_MARKER}
3. "## What I found": one bullet per finding the plan rests on. Each is the fact with its number, then what it means for them. Leave out what the sections below show: the cost evidence, the budget math, the ads and the settings.
4. ${GOAL_COST_MARKER}
5. ${BUDGET_MARKER}
6. The tradeoffs from propose_strategy that the budget section doesn't already say, in one to three plain sentences. Skip this when it says them all.
7. ${TEST_MARKER}
8. ${BUYER_MARKER}
9. ${ADS_MARKER}
10. ${SETTINGS_MARKER}
11. ${WATCH_PLAN_MARKER}
12. Only when something should be fixed before launch, such as on their page or pixel: "## Fix before launch", one bullet each: the problem, then the fix.
13. Only when they went ahead without something: "## Still open", one bullet each: what is missing, what it changes, and how to send it to you.
14. ${NEXT_STEPS_MARKER}
15. The go_button propose_strategy returned, on its own line, as the last thing in the message.
Write the parts in your own words the same way: short sentences that each carry a fact or a decision. Say exactly what you will do and what they need to do.`;

const onBenchmarks = (research) => (research?.sections?.economics?.options || []).some((o) => o.projected?.source === "category_research");

function strategyBrief({ strategy, closedGaps, research, wentAheadOn }) {
  // Going ahead from where leads go leaves that call to Blot; [RESEARCH] names the questions never asked.
  if (!currentStrategy(strategy)) return wentAheadOn === "destination" ? `They went ahead without choosing where leads go, so that is yours to decide.\n${BLUEPRINT}` : BLUEPRINT;
  return [
    "The strategy in [STRATEGY] is waiting on the owner.",
    closedGaps?.length ? `They just gave you what was open (${closedGaps.join(", ")}), and [RESEARCH] is read again with it. Call propose_strategy with the revised strategy so the numbers use it.${onBenchmarks(research) ? " The cost is still a benchmark, so any gap to break-even is what the test has to beat." : ""}` : null,
    "Answer questions about it from [STRATEGY] and [RESEARCH]. Its numbers are goals the test works toward, so say what they aim for and what would move them, never what will happen.",
    `If they want something changed, or what they said changes your recommendation, make the call and call propose_strategy with the full revised strategy and a change_summary. Show what changed and what it did to the goals rather than the whole blueprint again. For each section the change moved, put its marker on its own line to show it as now recorded: ${[SUMMARY_MARKER, GOAL_COST_MARKER, BUDGET_MARKER, TEST_MARKER, ADS_MARKER, SETTINGS_MARKER, WATCH_PLAN_MARKER].join(", ")}.`,
    `End every reply with [${agreeButtonLabel(strategy)}](/action/go) on its own line, so they can approve whenever they're ready.`,
  ].filter(Boolean).join("\n");
}

function creativesBrief({ strategy }) {
  const ads = currentStrategy(strategy)?.strategy?.ads || [];
  const needed = adsNeedingCreative(strategy);
  const theirs = ads.map((a, i) => (a.creative_source === "owner_asset" ? i : null)).filter((i) => i !== null);
  return [
    `The strategy is agreed. ${adLabelList(needed)} need${needed.length === 1 ? "s" : ""} a picture.${theirs.length ? ` ${adLabelList(theirs)} run${theirs.length === 1 ? "s" : ""} their own finished ad as it is.` : ""}`,
    "If none are drafted yet, draft them now with propose_ad_scenes by ad_index. The angle, hook and copy come from the strategy, so pass only what shapes the picture: the shot, the words on the image, their own direction, a reference.",
    "Show each as one line of what the picture is and the words on it. If a reference or one of their own creatives would help an ad, ask them to share it with `#`.",
    `Ask if they'd change anything, and end with ${SCENES_GO_BUTTON} on its own line as the last thing in the message.`,
    "When they say go, call confirm_ad_scenes, then build_campaign.",
  ].join("\n");
}

const BUILD = "Every ad has its creative agreed. Call build_campaign now; it builds the agreed strategy exactly. Keep your reply short: the plan and the ads are building, and what happens next.";

export function renderPhaseBrief(phase, ctx = {}) {
  const body = phase === PHASES.INTAKE ? intakeBrief(ctx)
    : phase === PHASES.PRODUCT ? productBrief(ctx)
      : phase === PHASES.DESTINATION ? destinationBrief(ctx)
        : phase === PHASES.GAPS ? gapsBrief(ctx)
          : phase === PHASES.STRATEGY ? strategyBrief(ctx)
            : phase === PHASES.CREATIVES ? creativesBrief(ctx)
              : phase === PHASES.BUILD ? BUILD
                : null;
  return body ? `[THIS STEP: ${phase}]\n${body}` : "";
}
