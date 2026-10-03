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
 * ## Why a redirect and not a deletion
 *
 * Dropping the tools outright leaves the model with no way to act on a request
 * it can see is about an image, and this repo has watched what fills that gap:
 * prose describing work that never happened. So the tools stay visible and
 * callable, and calling one hands back the move that actually works —
 * user_direction (and reference, when they pointed at an image they shared) on
 * that ad in propose_ad_scenes. The build then renders what they asked for, once.
 */

/**
 * The tools that MAKE an ad. remove_background and upscale_image are utilities on
 * an image the owner already has — they cannot produce a campaign creative, so
 * holding them would only take away something harmless.
 */
export const STUDIO_AD_TOOLS = ["edit_image", "propose_ad_ideas", "generate_ad", "replicate_ad", "compose_images"];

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

/** What a held tool hands back instead of running. */
function redirect(toolName) {
  return JSON.stringify({
    error: `${toolName} does not make campaign creatives. build_campaign does.`,
    why:
      "This conversation is building a campaign. An image made here is a loose "
      + "chat image: it is bound to no ad, the build cannot see it, and the owner "
      + "is left saving it by hand to a library it then has to be mapped back out of.",
    fix:
      "Carry what the owner asked for into the build instead. Their words belong in "
      + "that ad's angle, hook and copy when you record the strategy, which is what "
      + "each picture is art-directed from. If they pointed at an image they shared, "
      + "set that ad's creative_source to owner_reference with its asset_id, and the "
      + "picture gets built from their image. Once the draft exists they can change "
      + "any ad on the campaign page.",
    do_not:
      "Do not tell the owner you edited or generated anything. Nothing was made. "
      + "Say what you are going to put in the shot and draft it.",
  });
}

/**
 * Replace the ad-making studio tools' execute with the redirect, keeping their
 * name, description and schema so the model still sees a well-formed tool.
 */
export function holdStudioToolsDuringBuild(tools, ctx) {
  if (!isCampaignBuildTurn(ctx)) return tools;
  const next = { ...tools };
  // ⚠️ IDEAS FOR A DRAFT'S OWN AD ARE NOT A LOOSE CHAT IMAGE: with a draft in scope, a pick builds
  // into that ad (migration item 3, 2026-10-02), so propose_ad_ideas stays open for it.
  const draftInScope = Boolean(ctx.creativePhasePlanId || (ctx.plan && ctx.planId));
  for (const name of STUDIO_AD_TOOLS) {
    if (!next[name]) continue;
    if (name === "propose_ad_ideas" && draftInScope) continue;
    next[name] = { ...next[name], execute: async () => redirect(name) };
  }
  return next;
}
