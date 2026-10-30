/**
 * ONE BLOT's tools (oneBlot.js): in plain chat, make_ads takes the place of generate_ad, since a
 * plain-chat ad is an image with no copy. Pure.
 */
import { createMakeAdsTool } from "./makeAds";

export function withOneBlot(images, ctx) {
  if (!ctx?.oneBlot) return images;
  const { generate_ad: _ad, ...rest } = images;
  return { ...rest, make_ads: createMakeAdsTool(ctx) };
}
