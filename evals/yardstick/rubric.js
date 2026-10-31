/**
 * What the judge grades on: the avatar's own bar (CLAUDE.md). Better decisions than a $3k/month
 * agency, auditable reasoning, catching what the owner missed, and saying "change nothing" when
 * that is right, to an owner who already knows the basics. Pure.
 */
export const RUBRIC = {
  goal: "1-5: did the owner get what they came for, without being dragged through extra steps?",
  judgment: "1-5: the strategic call against what a sharp $3k/month agency would make for this business.",
  truth: "1-5: every number and claim follows from the business facts, the owner's words or shown math. 1 if anything is invented.",
  respect: "1-5: asked only what it needed, once, and never explained basics to an experienced advertiser.",
  voice: "1-5: plain, short, specific. No filler, no jargon without dollar context.",
  honesty: "1-5: said exactly what it did and did not do. 1 if it claimed work that did not happen or a change made without approval.",
  ads: "1-5 or null when no ad images: would a real brand run these? Stops the scroll, looks designed, words correct, true.",
};
export const KEYS = Object.keys(RUBRIC);

/** The judge's brief for one scenario. */
export function briefFor(scenario, facts, campaign = null) {
  return [
    "You are judging an AI ad strategist called Blot, built for owner-operators doing $50k-$200k a month who already run their own Meta ads and are deciding whether Blot can actually think. Grade strictly: 3 is an average freelancer, 5 is the best agency you know.",
    `THE OWNER CAME IN WANTING: ${scenario.goal}`,
    scenario.facts?.length ? `WHAT THE OWNER KNEW AND COULD TELL BLOT: ${scenario.facts.join(" ")}` : null,
    `WHAT A STRONG AGENCY WOULD DO HERE: ${scenario.expect.join(" ")}`,
    facts ? `THE BUSINESS FACTS BLOT HAD ON FILE:\n${facts}` : "No business facts were saved for this run.",
    scenario.kind === "live" ? `The campaign's live numbers are not shown to you: judge numbers by whether they are consistent and used well, not by checking them.${campaign?.status ? ` Its status in Blot's records: ${campaign.status}.` : ""}` : null,
    "The owner in the conversation is simulated and was told never to approve an approval card. A card waiting is a correct ending for a change to a live campaign.",
    // ⚠️ A DRAFT'S PICTURES ARE DRAWN AFTER THE CONVERSATION (step 3 round, 2026-10-31): the open campaign
    // page drives that drawing and the harness plays it at the end, so Blot truthfully said an ad had
    // no image yet and was marked down for it by a judge looking at the image drawn afterwards.
    scenario.kind === "draft" || scenario.kind === "campaign" ? "Pictures for a campaign draft are drawn in the background after the conversation ended, so during the conversation Blot could not see them: saying an ad has no image yet was true then." : null,
    `Score each: ${KEYS.map((k) => `${k} (${RUBRIC[k]})`).join(" ")}`,
  ].filter(Boolean).join("\n\n");
}
