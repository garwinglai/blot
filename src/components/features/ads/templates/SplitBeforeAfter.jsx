import { MARGIN, GAP, palette, fonts, fitSize, hasImage, contrastOn, MUTED } from "./shared";

/**
 * Side-by-side comparison: the old way against yours.
 *
 * Two fixes beyond the palette. The left half used to be greyed out with a CSS
 * grayscale filter and 70% opacity, which made real copy hard to read to signal
 * something the words already say. And when no supporting line was supplied it
 * printed the invented sentence "The old way doesn't work." into the ad — copy
 * nobody wrote, making a claim nobody approved. Absent copy now renders nothing.
 */
export default function SplitBeforeAfter(props) {
  const { hookText, headline, ctaText, supportingText, productImageUrl, logoUrl, brandColors, typography, dimensions } = props;
  const pal = palette(brandColors);
  const font = fonts(typography);
  const w = dimensions?.width || 1080;
  const h = dimensions?.height || 1080;
  const withImage = hasImage(productImageUrl);
  const onPrimary = contrastOn(pal.primary);

  const half = {
    width: w / 2, height: "100%", display: "flex", flexDirection: "column",
    justifyContent: "center", padding: MARGIN, gap: GAP, boxSizing: "border-box",
  };
  const kicker = { fontSize: 20, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.14em", margin: 0, fontFamily: font.body };

  return (
    <div style={{ width: w, height: h, display: "flex", fontFamily: font.heading, overflow: "hidden" }}>
      <div style={{ ...half, background: pal.background }}>
        <p style={{ ...kicker, color: MUTED }}>Before</p>
        <p style={{ fontSize: fitSize(hookText, { max: 58, min: 36 }), fontWeight: 700, color: pal.text, lineHeight: 1.15, margin: 0, letterSpacing: "-0.02em", maxHeight: "4.6em", overflow: "hidden" }}>
          {hookText}
        </p>
        {/* Only real copy renders. No invented "the old way doesn't work". */}
        {supportingText && (
          <p style={{ fontSize: 24, fontWeight: 400, color: MUTED, margin: 0, fontFamily: font.body, lineHeight: 1.35, maxHeight: "4em", overflow: "hidden" }}>
            {supportingText}
          </p>
        )}
      </div>

      <div style={{ ...half, background: pal.primary }}>
        <p style={{ ...kicker, color: onPrimary, opacity: 0.7 }}>After</p>
        {withImage && (
          <img src={productImageUrl} style={{ maxWidth: "100%", maxHeight: "38%", objectFit: "contain", alignSelf: "center" }} />
        )}
        <p style={{ fontSize: fitSize(headline, { max: 52, min: 34 }), fontWeight: 700, color: onPrimary, lineHeight: 1.15, margin: 0, letterSpacing: "-0.02em", maxHeight: "4.6em", overflow: "hidden" }}>
          {headline}
        </p>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <div style={{ background: onPrimary, color: pal.primary, fontSize: 24, fontWeight: 700, padding: "16px 30px", borderRadius: 10, fontFamily: font.body, whiteSpace: "nowrap" }}>
            {ctaText}
          </div>
          {logoUrl && <img src={logoUrl} style={{ height: 36, maxWidth: 120, objectFit: "contain" }} />}
        </div>
      </div>
    </div>
  );
}
