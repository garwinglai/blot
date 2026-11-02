/**
 * ONE BLOT (owner call 2026-10-26, the main path since 2026-10-30): in plain chat, Blot owns the
 * conversation and the decisions, and one tool (make_ads) draws what it decided.
 *
 * ⚠️ WHY. The ideas path had moved the conversation into code: a separate angle finder and writer
 * that never saw the chat, a saved list of exactly three that each new set overwrote, numbers
 * matched in code, quote guards deciding whose words count. Dogfood 2026-10-26 (Northgate): "keep 1
 * and 2, more for 3" came back as three new ideas, the liked two were gone, and "Halloween, 1 day"
 * became the old Saturday ad saying "7 days". The chat had understood all of it.
 * What stays outside the chat is the craft (picture or layout, the image prompt, the look) and the
 * truth check, which reads what the owner said too. It runs whenever no campaign is in play (runBlot).
 */

/**
 * The effort a one-Blot turn runs at: ideas are a short reply whose value is in the thinking.
 * ⚠️ THE BUYERS ARE THOUGHT THROUGH IN THIS ONE CALL (eval 2026-10-28, 4 brands x 2 runs, blind
 * Opus): it tied a separate read_buyers call on grade (3.75 vs 3.69) and spoke first in 10s, not 29s,
 * so the separate call was deleted.
 */
export const ONE_BLOT_TIER = "high";

/**
 * ⚠️ A ROLE, NOT A RECIPE (owner call 2026-10-30). The angle rule used to list what to work out per
 * buyer (the moment it hurts, what they tried, what they fear, who else has a say) and asked for
 * buyers the owner never mentions. Every angle came back in that order, fear-led, and the core buyer
 * went missing (Blot's own "AI that runs your Meta ads" came seventh, after a spouse and an investor).
 * Now Blot is told who it is and what an angle is for, and [BUSINESS CONTEXT] does the grounding.
 * ⚠️ NO SENTENCE FRAME EITHER (eval 2026-10-30): "market to … who wants …" became every bullet's
 * skeleton and lost 7 of 8 blind pairs on variety. The opening says what it must do, in Blot's words.
 */
export const ANGLE_ROLE = "Give them the angles you would actually test, the way a senior media buyer who has run Meta ads for hundreds of businesses like this one would, in your own words and your own shape.";

/**
 * ⚠️ ONE ANGLE RULE, EVERY PLACE ANGLES COME UP (owner dogfood 2026-11-01): plain chat, a campaign
 * being set up, a draft's added ad, a live campaign's new ad, the analysis cards. Principles, no
 * format: a fixed shape ("X get Y. This is the ___ angle.") came back on every item. Numbers, kept
 * counting across lists: the 2026-10-27 "numbers were misread" that moved angles to bullets was the
 * chat's list renderer dropping `start` (a second list 6-10 showed as 1-5), fixed the same day.
 */
export const ANGLE_LIST = `An angle is who the ad is for and why they would buy, said plainly enough that the owner knows exactly what they are picking: never a catchy name for it. Each sells this product for a different reason, and each angle's bold line itself names what the product is, in the words [BUSINESS CONTEXT] uses to say what it is (what it is, not only what it does), as what that buyer gets, so someone scrolling who has never heard of it knows exactly what they would be getting. Every angle, not once for the whole list. Angles you picked yourself, and ones you name in a summary, are said the same way. What the picture shows and the words on it come after they pick, not in the ideas. Number the ideas, and keep counting across the conversation: a new list picks up after the last number, so every idea keeps one number and "5 and 6" always means the same two.`;

/**
 * Where a campaign is in play its history counts. ⚠️ PLAIN CHAT IS NOT TIED TO PAST CAMPAIGNS YET
 * (owner call 2026-10-31): it opened with "No past campaigns exist yet" on an account that had run
 * two, so it works from [BUSINESS CONTEXT] alone (THE_WORK, simple/theWork.js).
 */
export const ANGLE_THINKING = `${ANGLE_ROLE} ${ANGLE_LIST} Use what you know about this business, its product and how its ads have done, and only claims and numbers from its facts or from what the owner said.`;

/** What an angle is, wherever a tool takes one. */
export const ANGLE_FIELD = "Who to market to and why they would buy, as you discussed it.";

/**
 * ⚠️ THE AD'S NAME IS DATA, NOT THE SENTENCE (owner call 2026-10-30). Once angles were spelled out in
 * full, the bold sentence became the ad's label, and Meta names cut it at 40 characters ("Eco-conscious
 * shoppers who want their"). Buyers name ads with short fixed words so Ads Manager can filter by them.
 */
export const ANGLE_NAME = "A short name for this angle, 2 to 4 plain words, that names its ad in Ads Manager. When an angle this business has run before comes back, reuse that name word for word so the two can be compared.";

/** When Blot picks the angles itself (a build it was asked for). */
export const ANGLES_PICK = `${ANGLE_THINKING} Then pick, for each ad, the angle you would bet on, each a different bet.`;

/**
 * How Blot puts angles up outside One Blot's own block (a draft's added ad, a live campaign's new
 * test, a chat with a campaign in play): the same rule, since the chat comes up with every angle.
 */
export const ANGLES_IN_CHAT = `${ANGLE_THINKING} Say which you would make first and why, and ask which they want.`;

