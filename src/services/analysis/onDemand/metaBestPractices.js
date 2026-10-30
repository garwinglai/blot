/**
 * How Meta delivery behaves, as background the analyzer WEIGHS, each note saying how solid it is.
 *
 * ⚠️ BACKGROUND, NOT RULES. Rewritten 2026-10-29 from a list of rules lifted from 2026 agency
 * blogs ("raise budget 15-20% every 48-72 hours", "adding ad sets to test audiences is an
 * anti-pattern", "prefer CBO", "do not kill below ~50 conversions"). The model applied them as
 * Meta's word, and several were not: Meta publishes no budget-change percentage, the June
 * structure research (project_meta_2026_structure) found isolation a legitimate test and no
 * evidence for CBO-by-default, and the 50 is the bar for an AD SET to finish learning, not a fair
 * trial for one ad. The kill floor also contradicted the guard, which no longer vetoes judgment
 * (project_guard_runs_not_judges). See project_prompt_strings_are_not_comments: incident history
 * lives here, never in the text below.
 *
 * Research behind the budget note (2026-10-29): Meta's help center gives only a magnitude example
 * ($100 to $101 unlikely to restart learning, $100 to $1,000 may); Ads Manager has shown advertisers
 * "You can increase your daily budget up to $179 without reentering the learning phase" from $100
 * (Jon Loomer, Nov 2023); Loomer no longer advises the 20% cap (Apr 2026); no controlled test of
 * the 20% figure was found, and it traces to buyer word of mouth. Diminishing returns at higher
 * spend is the effect that does hold up.
 *
 * Also read by the free campaign diagnosis tool (services/tools/diagnoseCampaign.js).
 * Last reviewed: 2026-10.
 */

export const META_BEST_PRACTICES = [
  "## How Meta delivery behaves (background, reviewed 2026-10)",
  "",
  "Context for your judgment, each with how solid it is. This campaign's own numbers come first.",
  "",
  "- Learning (Meta's own documentation): an ad set learns until it gets about 50 optimization events in the week after its last significant edit. Significant edits are a change to targeting, creative or the optimization event, adding a new ad, changing the bid strategy, and pausing the ad set for 7 days or more. Pausing a single ad is not one of them. While learning, cost per result is less stable and usually worse than where it settles.",
  "- Budget changes (Meta's documentation plus field practice): a budget change restarts learning only when it is large, and Meta publishes no cutoff. Its own example is that $100 to $101 will not and $100 to $1,000 may, and Ads Manager has told some advertisers a raise of about 80% would not. Raising about 20% at a time is a common, cautious buyer habit from years when this was less clear. It is not a Meta rule, and well-known practitioners have dropped it. When the budget sits on the campaign, Meta moving money between ad sets restarts nothing, but changing the campaign budget can send several ad sets back into learning at once.",
  "- Diminishing returns (well established): more budget buys the next-cheapest results Meta can find, so each added dollar usually costs more per result than the current average. This, more than learning, is the lasting cost of scaling. Size a raise to the room between cost per result and break-even (or the goal), say what you expect the added spend to cost, and what you will watch to confirm it.",
  "- Structure (Meta's guidance plus field results that genuinely split): fewer, consolidated ad sets learn faster, and consolidation is the usual default. A separate ad set that gives an angle or audience its own read is a legitimate test when the budget can carry it to about 50 results a week.",
  "- Budget type (no good evidence either way): budgets on the campaign (CBO) or on each ad set (ABO) both work. With the budget on the campaign there are no ad set budgets to move. Do not recommend switching type as an upgrade on its own.",
  "",
  "Sources: Meta Business Help Center (About the learning phase; Significant edits and learning phase; About Advantage+ campaign budget), Jon Loomer (2023, 2026), practitioner write-ups.",
].join("\n");
