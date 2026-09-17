/**
 * Who the ads are written for: who they are and the moment they need it, which is what
 * the owner reads the ads against. What they do today, doubt and baulk at stays on the
 * record for the creative work rather than in the message. Pure.
 */
import { clean, join, label, lowerFirst, para } from "./docFormat";

export const BUYER_MARKER = "{{buyer}}";

export function renderBuyerBlock(ctx) {
  const buyer = ctx?.strategy?.buyer;
  if (!clean(buyer?.who)) return "";
  const trigger = lowerFirst(buyer.trigger);
  return join(label("Who the ads are for"), para(buyer.who, trigger ? `They need it when ${trigger}` : null));
}
