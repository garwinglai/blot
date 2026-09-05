import { renderOgImage, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og/renderOgImage";
import { MONTHLY_SPEND } from "@/content/apply";

/**
 * Same card as opengraph-image.js. Next needs both files: X reads twitter:image
 * and ignores og:image when a Twitter card is declared, and the root layout
 * declares `twitter.card = "summary_large_image"` for the whole site. Without
 * this file, /apply would fall back to the site-wide default card on X while
 * showing the giveaway one everywhere else.
 */
export const runtime = "nodejs";
export const alt = `Blot will spend $${MONTHLY_SPEND.toLocaleString()} a month on ads for one US product business`;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function ApplyTwitterImage() {
  return renderOgImage({
    headline: `$${MONTHLY_SPEND.toLocaleString()} a month of ads, on us`,
    sub: "You pay it back only if it makes you money",
  });
}
