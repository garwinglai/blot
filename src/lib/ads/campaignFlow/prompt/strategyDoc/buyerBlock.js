/** Who the ads are written for, as the strategy recorded them. Pure. */
import { clean, fence, heading, join } from "./docFormat";

export const BUYER_MARKER = "{{buyer}}";

const LABELS = [
  ["who", "Who they are"],
  ["does_today", "What they do now"],
  ["believes", "What makes them doubt it"],
  ["friction", "What stops them buying"],
  ["trigger", "When they need it"],
];

export function renderBuyerBlock(ctx) {
  const buyer = ctx?.strategy?.buyer;
  if (!buyer) return "";
  const rows = LABELS.map(([key, label]) => (clean(buyer[key]) ? { label, value: clean(buyer[key]) } : null)).filter(Boolean);
  return rows.length ? join(heading("Who the ads are for"), fence("facts", { rows })) : "";
}
