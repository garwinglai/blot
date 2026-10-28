/**
 * ONE BLOT's tools (oneBlot.js): in plain chat with the switch on, make_ads takes the place of the
 * ideas tool and the ad tool, since Blot now writes the ideas and decides the ads itself. Pure.
 */
import { createMakeAdsTool } from "./makeAds";

export function withOneBlot(images, ctx) {
  if (!ctx?.oneBlot) return images;
  const { propose_ad_ideas: _ideas, generate_ad: _ad, ...rest } = images;
  return { ...rest, make_ads: createMakeAdsTool(ctx) };
}
