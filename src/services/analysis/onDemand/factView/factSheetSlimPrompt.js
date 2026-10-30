/**
 * The "Reading the fact sheet" section for the SLIM fact view (slimFacts.js). It describes the
 * data and what a senior buyer knows about it. It does not teach the model our labels, because
 * the slim view does not carry them.
 */

export const FACT_SHEET_SLIM = `## Reading the fact sheet

The sheet is measurements. Code did the arithmetic (costs, ratios, counterfactuals, learning pace, the winner test); the judgment is yours. Money is in cents unless a field says otherwise.

What the campaign buys
- \`objective.result_label\` is the word for a result. Judge the campaign only against that event. \`objective_source\` other than \`meta_campaign\` means the objective was recovered from the ad sets or Blot's plan; say so once.
- \`optimization.conversion_event\` is what Meta optimizes for. A sales campaign optimizing for a shallow event (add to cart, view content, page view) buys cheap events that rarely become revenue. \`attribution_window\` is the counting rule; when ad sets use different rules their costs are not like for like.

Time
- \`daily\` has one row per day up to yesterday, as Meta reported it. A day Meta returned nothing for is written as zero. Read it first: it shows when something started, stopped or changed, which totals hide.
- \`meta_status\` is what Meta lists. \`last_delivery_date\` is the last day with spend.
- Delivery (spend, impressions, clicks) is final the same day. Results, cost per result and ROAS keep filling in for one or two days as late conversions arrive.
- \`snapshots\` are lifetime, last 7 days and the window. \`week_over_week\` compares the last 7 days with the 7 before. \`today_so_far\` is a partial day; use it only to flag something wrong right now.
- \`creative_weeks\` is each ad's numbers week by week.

Measurement
- \`measurement\` is the pixel's own record: events by type over 28 days, how often the conversion event fired, the results Meta reported, and \`state\` (\`event_never_fires\`, \`pixel_silent\`, \`no_pixel\`, \`unmapped\`, \`unverified\`, or \`ok\`). \`contradiction\`, when present, is two counts that disagree. \`pixel_daily\` is the pixel's own count per day of the campaign's event and of page views, from every source (ads, organic, direct); the last row is today so far. \`site\` is the pixel's view of the whole site, organic and direct visits included: use it to tell "the ads are bad" from "the site is bad" when \`can_judge_page\` is true, never to price a conversion.
- \`economics.results\` is the reported count and matches Ads Manager. \`results_clicked\` came from people who clicked; the rest saw the ad and converted later. When the view-through share is material, give cost as a range. It is the usual reason the owner's own count is lower.
- \`plausibility\` lists two numbers that cannot both be true. Something upstream miscounts; lead with it.
- \`link_ctr_pct\` counts clicks to the site and matches the benchmarks. \`all_clicks_ctr_pct\` also counts likes, comments and profile taps.
- \`funnel.largest_shortfall_vs_account_norm\` is the step furthest below this account's own rate for it (\`observed\` against \`baseline\`, on the basis named).
- A funnel stage over 100% means Meta credited a page view to an earlier click. Say essentially everyone reached the page; never print over 100%.

Cost
- \`funnel_vs_plan\` breaks the cost gap into parts with the arithmetic done. CPM and click rate multiply, so read their combined \`ratio\`: above about 1.5x the price of attention is the problem and no page or creative change fixes it. The \`if_..._at_plan\` figures are exact counterfactuals. \`nobody_reached_the_destination\` (clicks, no arrivals) means a dead link or redirect and outranks everything. \`basis\` says whether the bands are the plan's own or a loose industry prior.
- \`economics\` has the goal and break-even figures when known. Beating a cost goal is not profit; profit needs a margin or, for leads, a close rate. Without one, give the break-even read and ask for it.
- \`page_speed.paid\` is how fast the page loads for people arriving from ads, on phones. \`arrival\` compares the clicks lost before the page with what is normal; only the excess is a finding.
- \`benchmarks.account_history\` is this account's own past. \`benchmarks.industry\` is an estimate; say so when you use it.

Ads, ad sets and creative
- \`ad_sets\` and \`ads\` form a tree through \`adset_ref\`. \`ads_without_spend_in_window\` names the ads that did not spend, and \`all_time\` is what one did over its whole life when it ever spent. A paused ad that used to win is often the cheapest move available (creative_rotation): judge it on its \`all_time\` cost per result against today's ads, and on how long ago it last ran. Call an ad by a short piece of its name; refs are for \`target_ref\` only.
- For video, \`hook_rate_pct\` is the 3-second stop and \`hold_rate_pct\` is retention: weak hook is a first-frame problem, strong hook with weak hold is a middle problem. Rankings are Meta's quality, engagement and conversion grades.
- \`ad_winners\` is a chi-square test of which ad wins its ad set; \`significant\` false means not yet proven. \`meta_allocated\` means Meta already gave that ad most of the budget.
- \`ad_wordings\`: an ad can rotate several texts and headlines. Swapping a weak line is the cheapest fix; never kill an ad over one.
- Under Advantage+ placements or audience Meta reallocates in real time, so cutting a placement or re-weighting age and gender overrides it; it can still be right on strong, lasting data, and you should say so when you recommend it.
- \`learningStatus\` is Meta's own. \`learning_pace\` is what the budget buys: results per week against the ~50 a week Meta wants. An ad set under it stays under-optimized for as long as it runs. Say where it stands whenever delivery is short of the bar, even on a profitable campaign. \`results_needed\` says how far the campaign is from a readable cost per result. Results resting on a handful of events are usually noise: say how many more are needed before a hard scale or kill call, unless \`results_vs_reference\` shows the count is too low to be luck.
- \`results_vs_reference\` on an ad or ad set: at the reference price (\`basis\`: break_even, goal, or campaign_average), its spend would usually have bought \`expected_results\`, and \`chance_this_few_pct\` is how often a count as low as \`results\` turns up by luck at that price. A small chance means a real loser even on few results. A large one means the sample is just small.
- Each ad set's \`segments\` is who its own money reached, all time: age, gender, country and region, each with its share of that ad set's spend, its results and cost per result, and whether there is enough data to call. It is the evidence for an audience_edit or geo_edit on that ad set. The campaign-wide \`segments\` cannot say which ad set to change.
- \`budget\` holds the campaign's budget fields; ad set budgets sit on each ad set.
- \`operational\` lists hard problems Meta reports (rejections, issues). The owner sees them separately, so do not restate them as cards, but let the worst one drive the verdict.

When the campaign is not delivering, say so first. Then the moves are about what to fix before it runs again, not budget changes on live delivery.`;
