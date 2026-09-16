/**
 * What happens after this message, step by step, including what the owner does. Written
 * out in full every time, so nobody has to guess what the button starts. Pure.
 */
import { adLabelList } from "@/lib/ads/creative/adNumbering";
import { heading, join } from "./docFormat";

export const NEXT_STEPS_MARKER = "{{next_steps}}";

export function renderNextStepsBlock(ctx) {
  const ads = ctx?.strategy?.ads || [];
  if (!ads.length) return "";
  const needImages = ads.map((a, i) => (a.creative_source === "owner_asset" ? null : i)).filter((i) => i !== null);
  const all = needImages.length === ads.length;
  const which = all ? `each of the ${ads.length} ${ads.length === 1 ? "ad" : "ads"}` : adLabelList(needImages);
  const steps = [
    "**You approve this plan** with the button below. Or tell me what to change, and I'll revise it first.",
    needImages.length ? `**I write an image prompt for ${which}.** You approve or edit each one before any image is made.` : null,
    needImages.length
      ? "**Once you approve the prompts, I make the images and set up the campaign as a draft** for you to review."
      : "**I set up the campaign as a draft** for you to review, with your own finished ads.",
    "**Nothing runs or spends until you launch it.**",
  ].filter(Boolean);
  return join(heading("What happens next"), steps.map((s, i) => `${i + 1}. ${s}`).join("\n"));
}
