/**
 * Hold the studio image tools while a campaign is being BUILT.
 *
 * build_campaign makes a campaign's creatives. The studio tools are for a
 * standalone image the owner asks for, or refreshing a LIVE campaign's ad. The
 * rule has been written out in [THE BUILD] for a while — "BUILD_CAMPAIGN MAKES
 * THE CREATIVES, not the image studio tools… This covers EDITING a reference
 * too" — but it was only ever prose, and the tools stayed on the menu on every
 * planning turn.
 *
 * Live 2026-08-18 it went exactly the way an ungated rule goes. Mid-build, the
 * owner said "update that to our brandkit, and for the image on the left, change
 * that to a product of your choice" — a sentence that reads like an image edit
 * if you look at it alone. edit_image ran, and the owner got a loose card
 * offering "Save Image to Library" instead of a direction recorded against Ad 1.
 *
 * The damage was not the stray card. Saving it registered the image as a shared
 * asset, so the conversation then held TWO ad_ready finished ads, and
 * propose_ad_scenes refuses to draft while one is unaccounted for. The build
 * deadlocked: three turns of the same question, not one shot drafted.
 *
 * ## Why a held action answers and does not vanish
 *
 * Dropping the tools outright leaves the model with no way to act on a request
 * it can see is about an image, and this repo has watched what fills that gap:
 * prose describing work that never happened. So the tools stay visible and
 * callable, and calling one hands back the move that actually works —
 * user_direction (and reference, when they pointed at an image they shared) on
 * that ad in propose_ad_scenes. The build then renders what they asked for, once.
 */

/**
 * Is this turn building a NEW campaign?
 *
 * A campaign in scope means the owner is working a LIVE campaign, where
 * refreshing an ad through the studio is the documented path — so that turn is
 * never held. Otherwise planning and building are the beats that end in
 * build_campaign, and the creatives belong to it.
 */
export function isCampaignBuildTurn(ctx = {}) {
  if (ctx.hasCampaignContext) return false;
  return ctx.mode === "plan" || ctx.mode === "build";
}

/**
 * What an ad-making action hands back on a build turn instead of running (make_ads in chat,
 * edit_image edit and compose). ⚠️ BY ACTION, NOT BY TOOL (step 3, 2026-10-31): the tools that held
 * whole were merged, and removing a background or upscaling never made an ad.
 */
export const HELD_DURING_BUILD = "This conversation is building a campaign, and a picture made here would be bound to no ad. "
  + "Carry what the owner asked for into the build instead: their words go in that ad's angle, hook and copy when you record the strategy, "
  + "and an image they pointed at becomes that ad's owner_reference. Nothing was made, so do not say you edited or generated anything. "
  + "Once the draft exists they can change any ad on the campaign page.";
