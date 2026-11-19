/**
 * make_ads: every way Blot makes an ad, in chat or on a campaign draft (step 3, one tool for five).
 * The ad writer and the drawing are the same for all of them; what differs is where the ad lands.
 *
 * ⚠️ ONE INPUT, MAPPED ONTO EACH OLD TOOL. The five took different shapes for the same idea (angles as
 * strings, as objects, an ads list), so the model gets one: `ads`, each with its angle and anything
 * settled about it, and the map below hands each old tool its own fields.
 */
import { z } from "zod";
import { mergeTool } from "./mergeTool";
import { createMakeAdsTool } from "@/lib/ai/agents/blot/oneBlot/makeAds";
import { createGenerateAdTool } from "@/lib/ai/agents/blot/imageTools/generateAd";
import { createReplicateAdTool } from "@/lib/ai/agents/blot/imageTools/replicateAd";
import { createBuildAdFromIdeaTool } from "@/lib/ai/agents/blot/creativePhase/tools/buildAdFromIdea";
import { createGenerateRemainingCreativesTool } from "@/lib/ai/agents/blot/creativePhase/tools/generateRemainingCreatives";
import { GENERATE_AD_INPUT } from "@/lib/ai/agents/blot/imageTools/generateAdSchema";
import { isCampaignBuildTurn, HELD_DURING_BUILD } from "@/lib/ai/agents/blot/imageTools/holdStudioToolsDuringBuild";
import { ANGLE_FIELD, ANGLE_NAME } from "@/lib/ai/agents/blot/oneBlot/oneBlot";

const ad = z.object({
  angle: z.string().max(600).describe(ANGLE_FIELD),
  name: z.string().max(60).optional().describe(`Campaign drafts: ${ANGLE_NAME}`),
  words: z.string().max(300).optional().describe("Exact words for the image, only when you and the owner settled them."),
  picture: z.string().max(800).optional().describe("Anything agreed about the picture. For an ad the owner described themselves: their description, with every piece of text for the image in quotes."),
  exact: z.boolean().optional().describe("True for an ad the owner described themselves: made exactly as they said, nothing added."),
  ad_index: z.number().int().min(0).optional().describe("Campaign drafts: which ad (0-based)."),
});

const SHARED = {
  ads: z.array(ad).min(1).max(5).describe("The ads to make, in order."),
  owner_said: GENERATE_AD_INPUT.owner_said,
  product_ids: GENERATE_AD_INPUT.product_ids, product_name: GENERATE_AD_INPUT.product_name,
  product_image_urls: GENERATE_AD_INPUT.product_image_urls, screen_image_url: GENERATE_AD_INPUT.screen_image_url,
  results_say: GENERATE_AD_INPUT.results_say, aspect_ratio: GENERATE_AD_INPUT.aspect_ratio,
};
const DRAFT = {
  own_ad_image_name: z.string().optional().describe("Their own finished ad, by its name in the shared images, run as this ad's picture."),
  new_take_on_ad: z.number().int().min(1).optional().describe("Another take on one of the campaign's ads: that ad's number."),
  owner_left_angles_to_you: z.boolean().optional().describe("True only when the owner's own words handed you the choice of angles."),
};

const withWords = (a) => [a.picture, a.words && `The words on the image: "${a.words}".`].filter(Boolean).join(" ") || undefined;
const product = (i) => ({ product_ids: i.product_ids, product_name: i.product_name, product_image_urls: i.product_image_urls, aspect_ratio: i.aspect_ratio });

/** The campaign-in-play chat path takes angles and one agreed picture. Pure. */
export function asGenerateAd(i, userMessage = "") {
  const ads = i.ads || [];
  const described = ads.length === 1 && ads[0].exact;
  return {
    ...product(i), screen_image_url: i.screen_image_url, results_say: i.results_say,
    owner_said: i.owner_said || userMessage || undefined,
    angles: described ? [] : ads.map((a) => (a.words ? `${a.angle} The words on the image: "${a.words}".` : a.angle)),
    picture: described ? ads[0].picture : ads.find((a) => a.picture)?.picture,
  };
}

export function createMakeAdsMergedTool(ctx = {}) {
  const held = isCampaignBuildTurn(ctx);
  const draft = Boolean((ctx.plan && ctx.planId) || ctx.creativePhase || ctx.creativePhasePlanId);
  const replicate = createReplicateAdTool(ctx);
  return mergeTool({
    description:
      "Make finished ads. You settle each ad's angle with the owner; Blot's ad writer writes the words and designs the picture from the business's facts and real customer quotes, which you never see, so an ad using a quote always comes here. "
      + "First say in one line which ads you are making. "
      + "chat: draw the ads they chose, all in one call. On a live campaign it writes the copy too and is a new test; once they okay one, add it with add_ad_to_campaign. "
      + "copy_reference: rebuild a reference ad they shared around their product; ask exact or inspired first unless they said (fidelity). "
      + "draft_ad: build one ad on the campaign draft from the angle you settled (or their own ad, or a new take); it fills in on the draft by itself, so describe nothing before it lands. "
      + "draft_rest: build every open ad on the draft; each open ad with no angle needs one in ads (with ad_index), settled with the owner unless they told you to pick.",
    actions: {
      // ⚠️ A GATED ACTION KEEPS ITS TOOL (step 7): its fields stay in the schema, so the schema is the
      // same on every turn, and it answers why it cannot act.
      chat: {
        ...(ctx.oneBlot
          ? { tool: createMakeAdsTool(ctx), fields: SHARED, args: (i) => ({ ...product(i), screen_image_url: i.screen_image_url, ads: i.ads }) }
          : { tool: createGenerateAdTool(ctx), fields: SHARED, args: (i) => asGenerateAd(i, ctx.userMessage) }),
        ...(held && { why: HELD_DURING_BUILD }),
      },
      copy_reference: { tool: replicate, args: (i) => ({ ...i, prompt: i.prompt || withWords(i.ads?.[0] || {}) }), ...(held && { why: HELD_DURING_BUILD }) },
      draft_ad: {
        ...(!draft && { why: "There's no campaign draft here. Use chat." }),
        tool: createBuildAdFromIdeaTool(ctx), fields: DRAFT,
        args: (i) => ({
          angle: i.ads?.[0]?.angle, name: i.ads?.[0]?.name, picture: withWords(i.ads?.[0] || {}),
          ad_index: i.ads?.[0]?.ad_index, owner_said: i.owner_said, reference_image_name: i.reference_image_name,
          reference_mode: i.fidelity, own_ad_image_name: i.own_ad_image_name, new_take_on_ad: i.new_take_on_ad,
        }),
      },
      draft_rest: {
        tool: createGenerateRemainingCreativesTool(ctx), fields: DRAFT,
        args: (i) => ({ angles: (i.ads || []).map((a) => ({ ad_index: a.ad_index, angle: a.angle, name: a.name })), owner_left_angles_to_you: i.owner_left_angles_to_you }),
      },
    },
  });
}
