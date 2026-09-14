import { renderOgImage, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og/renderOgImage";
import { MONTHLY_SPEND } from "@/content/apply";

/**
 * The share card for /apply.
 *
 * ⚠️ This page needs its own and almost nothing else does. Most of the site is
 * forwarded by people who already know what Blot is, so the default card is
 * right. This link gets pasted into group chats and DMs by strangers, where the
 * card is the entire pitch and the reason anyone clicks is the number. The
 * generic tagline buries it.
 *
 * ⚠️ The number comes from content/apply.js, so a card and a page can never
 * disagree about how much money is on offer.
 */
export const runtime = "nodejs";
export const alt = `Blot will spend $${MONTHLY_SPEND.toLocaleString()} a month on ads for one US product business`;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function ApplyOpengraphImage() {
  return renderOgImage({
    headline: `$${MONTHLY_SPEND.toLocaleString()} a month of ads, on us`,
    sub: "You pay it back only if it makes you money",
  });
}
