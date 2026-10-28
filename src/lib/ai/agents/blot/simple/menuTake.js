/**
 * What the chat gets back after a campaign's ads go up on the checklist: why each one exists, and
 * how to talk about them. Its words become the menu's opener (renderAngleOptionsDocument `take`).
 *
 * ⚠️ BLOT TALKS, THE CHECKLIST STAYS IN CODE (owner call 2026-10-26). The turn used to stop right
 * after the tool (say_nothing_more) under a fixed headline, so every menu read the same and the
 * owner never heard why an ad was there. The checklist, its numbers and the budget line are still
 * assembled in code, so the model never retells, renumbers or counts them (renderAngleOptionsDocument).
 * Its key is `talk`, not `say`, so withNotes' check line can ride beside it.
 */
export const MENU_TAKE = "The checklist prints under your message, with the budget line. Above it, talk to the owner the way their creative strategist would, "
  + "in 2 or 3 short plain sentences: who these ads are for, which you would run first and why, and which is the riskier bet. "
  + "Call ads by a few words of what they argue, from `ads`. Never list them, retell them one by one, number them or say how many to run, "
  + "and end without a question.";

/** The tool result's part for the chat. `ads`: the writer's ads. Pure. */
export function menuTake(ads = []) {
  return {
    ads: (ads || []).map((ad) => ({ argues: ad.argument, for: ad.who, why: ad.why, stops_the_scroll: ad.why_it_stops })),
    talk: MENU_TAKE,
  };
}
