import { MARGIN, GAP, palette, fonts, fitSize, hasImage, contrastOn, MUTED, HAIRLINE } from "./shared";

/**
 * Candid, first-person framing: an image with a spoken-sounding caption.
 *
 * THIS TEMPLATE NO LONGER FAKES A SOCIAL POST. It used to draw post chrome — an
 * avatar dot, the invented handle "@customer_review", and a like heart — around
 * whatever image it was given. That is a fabricated endorsement: it presents an
 * ad as an organic customer post from an account that does not exist. It breaks
 * Meta's advertising policies and is exactly the deceptive-testimonial pattern
 * the FTC endorsement guides cover, and it shipped on every render regardless of
 * whether the business had a single customer.
 *
 * What is left is the part that was actually doing the work: a full-bleed candid
 * image and a caption that sounds like a person. Attribution appears only when a
 * real handle is passed in.
 */
export default function UgcStyle(props) {
  const { hookText, headline, productImageUrl, logoUrl, reviewAuthor, brandColors, typography, dimensions } = props;
  const pal = palette(brandColors);
  const font = fonts(typography);
  const w = dimensions?.width || 1080;
  const h = dimensions?.height || 1080;
  const withImage = hasImage(productImageUrl);
  const caption = hookText || headline;

  return (
    <div style={{ width: w, height: h, background: pal.background, display: "flex", flexDirection: "column", fontFamily: font.heading, overflow: "hidden" }}>
      {withImage ? (
        <div style={{ width: "100%", height: "62%", overflow: "hidden" }}>
          <img src={productImageUrl} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </div>
      ) : (
        // No photo: the quote becomes the frame. Large, spoken, left-aligned, on
        // a solid brand field so it still stops a scroll.
        <div style={{ width: "100%", height: "62%", background: pal.primary, display: "flex", alignItems: "center", padding: MARGIN, boxSizing: "border-box" }}>
          <p style={{ fontSize: fitSize(caption, { max: 80, min: 44 }), fontWeight: 600, color: contrastOn(pal.primary), lineHeight: 1.18, margin: 0, letterSpacing: "-0.02em", maxHeight: "5em", overflow: "hidden" }}>
            {caption}
          </p>
        </div>
      )}

      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: MARGIN, gap: GAP }}>
        {/* The lower half always carries a message. With a photo above, that is
            the spoken caption; without one the caption has already been used as
            the hero, so the headline goes here instead. Showing neither would
            drop the ad's actual claim, which is how the productless render lost
            its headline entirely. */}
        <p style={{ fontSize: fitSize(withImage ? caption : headline, { max: 42, min: 28 }), fontWeight: 500, color: pal.text, lineHeight: 1.3, margin: 0, fontFamily: font.body, maxHeight: "3.9em", overflow: "hidden" }}>
          {withImage ? caption : headline}
        </p>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, borderTop: `1px solid ${HAIRLINE}`, paddingTop: GAP }}>
          {/* Attribution is data, never invented. No author, no byline. */}
          <span style={{ fontSize: 24, fontWeight: 500, color: MUTED, fontFamily: font.body }}>
            {reviewAuthor || ""}
          </span>
          {logoUrl && <img src={logoUrl} style={{ height: 36, maxWidth: 140, objectFit: "contain" }} />}
        </div>
      </div>
    </div>
  );
}
