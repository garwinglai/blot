import { MARGIN, GAP, palette, fonts, fitSize, hasImage, contrastOn, MUTED } from "./shared";

/**
 * Two halves: what hurts, then what fixes it.
 *
 * The old version leaned on a grayscale filter and a ✗ in a grey circle to say
 * "bad", which is decoration doing a job the words should do. The contrast is
 * structural now: the problem half is quiet paper with muted type, the solution
 * half is a solid field of brand colour. Nothing is greyed out, nothing wears an
 * icon, and the split still reads instantly at feed size.
 */
export default function ProblemSolution(props) {
  const { hookText, headline, ctaText, productImageUrl, logoUrl, brandColors, typography, dimensions } = props;
  const pal = palette(brandColors);
  const font = fonts(typography);
  const w = dimensions?.width || 1080;
  const h = dimensions?.height || 1080;
  const withImage = hasImage(productImageUrl);
  const onPrimary = contrastOn(pal.primary);

  const half = {
    width: "100%", height: h / 2, display: "flex", flexDirection: "column",
    justifyContent: "center", padding: `${GAP}px ${MARGIN}px`, gap: 20, boxSizing: "border-box",
  };
  const kicker = { fontSize: 20, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.14em", margin: 0, fontFamily: font.body };

  return (
    <div style={{ width: w, height: h, display: "flex", flexDirection: "column", fontFamily: font.heading, overflow: "hidden" }}>
      <div style={{ ...half, background: pal.background }}>
        <p style={{ ...kicker, color: MUTED }}>Before</p>
        <p style={{ fontSize: fitSize(hookText, { max: 68, min: 42 }), fontWeight: 700, color: pal.text, lineHeight: 1.14, margin: 0, letterSpacing: "-0.025em", maxHeight: "3.5em", overflow: "hidden" }}>
          {hookText}
        </p>
      </div>

      <div style={{ ...half, background: pal.primary }}>
        <p style={{ ...kicker, color: onPrimary, opacity: 0.7 }}>After</p>
        <div style={{ display: "flex", alignItems: "center", gap: 32, flex: 1 }}>
          {withImage && (
            <img src={productImageUrl} style={{ width: "34%", maxHeight: "100%", objectFit: "contain" }} />
          )}
          <p style={{ fontSize: fitSize(headline, { max: 60, min: 38 }), fontWeight: 700, color: onPrimary, lineHeight: 1.14, margin: 0, flex: 1, letterSpacing: "-0.02em", maxHeight: "3.5em", overflow: "hidden" }}>
            {headline}
          </p>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ background: onPrimary, color: pal.primary, fontSize: 26, fontWeight: 700, padding: "18px 36px", borderRadius: 10, fontFamily: font.body, letterSpacing: "-0.01em" }}>
            {ctaText}
          </div>
          {logoUrl && <img src={logoUrl} style={{ height: 40, maxWidth: 160, objectFit: "contain" }} />}
        </div>
      </div>
    </div>
  );
}
