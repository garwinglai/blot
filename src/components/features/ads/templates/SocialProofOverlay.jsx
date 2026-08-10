import { MARGIN, GAP, palette, fonts, fitSize, hasImage, contrastOn } from "./shared";

/**
 * A customer's words over the product.
 *
 * SOCIAL PROOF MUST BE REAL. This template used to hardcode a five-star row,
 * the literal string "4.9", and "— Verified Customer" into EVERY render,
 * regardless of whether the business had a single review. That is fabricated
 * social proof: it is against Meta's advertising policies, it is an FTC
 * deceptive-endorsement problem, and it breaks the rule the creative prompt
 * already enforces everywhere else (social proof only with real reviews).
 *
 * So rating and attribution are now DATA. When they are absent the template
 * renders the line as a plain statement with no stars and no invented
 * attribution — still a good ad, just not one claiming a customer said it.
 */
export default function SocialProofOverlay(props) {
  const {
    hookText, headline, supportingText, productImageUrl, logoUrl,
    reviewRating, reviewAuthor, brandColors, typography, dimensions,
  } = props;
  const pal = palette(brandColors);
  const font = fonts(typography);
  const w = dimensions?.width || 1080;
  const h = dimensions?.height || 1080;
  const quote = supportingText || hookText || "";
  const withImage = hasImage(productImageUrl);

  // Only a rating we were actually given renders as a rating.
  const rating = Number(reviewRating);
  const showRating = Number.isFinite(rating) && rating > 0 && rating <= 5;
  const attributed = Boolean(reviewAuthor);
  const isRealReview = showRating || attributed;

  // With a photo this is an overlay: text sits at the bottom over the image.
  // Without one there is nothing to overlay, and bottom-anchoring left the quote
  // stranded at the foot of an empty white frame. So the productless version
  // stops being an overlay and becomes a quote card — solid brand field, content
  // centred, quote set large enough to carry the whole ad.
  const textColor = withImage ? "#FFFFFF" : contrastOn(pal.primary);

  return (
    <div style={{ width: w, height: h, position: "relative", overflow: "hidden", fontFamily: font.heading, background: withImage ? pal.background : pal.primary }}>
      {withImage && (
        <>
          <img src={productImageUrl} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
          {/* A legibility scrim, not decoration: without it white type over an
              unknown photo fails the contrast gate on light images. */}
          <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.45)" }} />
        </>
      )}

      <div style={{ position: "relative", zIndex: 1, width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: withImage ? "flex-end" : "center", padding: MARGIN, gap: GAP }}>
        {showRating && (
          <div style={{ fontSize: 30, color: textColor, letterSpacing: 4, fontFamily: font.body }}>
            {"★".repeat(Math.round(rating))}
            <span style={{ letterSpacing: 0, marginLeft: 12, fontSize: 26 }}>{rating.toFixed(1)}</span>
          </div>
        )}

        <p style={{
          // Carrying the frame alone earns more size than sitting over a photo.
          fontSize: withImage
            ? fitSize(quote, { max: 62, min: 38 })
            : fitSize(quote, { max: 88, min: 50 }),
          fontWeight: 600, color: textColor, lineHeight: 1.18, margin: 0,
          letterSpacing: "-0.025em", maxHeight: "5.4em", overflow: "hidden",
        }}>
          {isRealReview ? `“${quote}”` : quote}
        </p>

        {attributed && (
          <p style={{ fontSize: 24, fontWeight: 500, color: textColor, opacity: 0.75, margin: 0, fontFamily: font.body }}>
            {reviewAuthor}
          </p>
        )}

        {headline && headline !== quote && (
          <p style={{ fontSize: 32, fontWeight: 400, color: textColor, opacity: 0.85, lineHeight: 1.3, margin: 0, fontFamily: font.body, maxHeight: "2.7em", overflow: "hidden" }}>
            {headline}
          </p>
        )}

        {logoUrl && (
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <img src={logoUrl} style={{ height: 40, maxWidth: 160, objectFit: "contain" }} />
          </div>
        )}
      </div>
    </div>
  );
}
