import { MARGIN, GAP, palette, fonts, fitSize, hasImage, ctaStyle, contrastOn, MUTED } from "./shared";

/**
 * Hook-led ad: the claim is the loudest thing in the frame, the product sits
 * under it, the CTA closes.
 *
 * With no product photo the picture slot disappears entirely and the hook takes
 * the space it leaves. That is the productless default, not a degraded state —
 * a big confident claim on a clean field is a real ad, where the old gradient
 * placeholder rectangle was visibly unfinished work.
 */
export default function BoldHookProduct(props) {
  const { hookText, headline, ctaText, productImageUrl, logoUrl, brandColors, typography, dimensions } = props;
  const pal = palette(brandColors);
  const font = fonts(typography);
  const w = dimensions?.width || 1080;
  const h = dimensions?.height || 1080;
  const withImage = hasImage(productImageUrl);

  // Typographic mode gets a much larger hook: it is carrying the ad alone.
  const hookSize = withImage
    ? fitSize(hookText, { max: 76, min: 46 })
    : fitSize(hookText, { max: 132, min: 68 });

  return (
    <div style={{ width: w, height: h, background: pal.background, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: MARGIN, fontFamily: font.heading, overflow: "hidden" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: GAP, flex: withImage ? "none" : 1, justifyContent: withImage ? "flex-start" : "center" }}>
        {/* A short rule instead of a decorative shape: it anchors the type to a
            corner and carries the brand colour without inventing an object. */}
        <div style={{ width: 88, height: 8, background: pal.accent, borderRadius: 4 }} />
        <p style={{ fontSize: hookSize, fontWeight: 800, color: pal.text, lineHeight: 1.04, margin: 0, letterSpacing: "-0.03em", maxHeight: "4.2em", overflow: "hidden" }}>
          {hookText}
        </p>
      </div>

      {withImage && (
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", flex: 1, padding: `${GAP}px 0` }}>
          <img src={productImageUrl} style={{ maxWidth: "72%", maxHeight: "100%", objectFit: "contain" }} />
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: GAP }}>
        {headline && headline !== hookText && (
          <p style={{ fontSize: 30, fontWeight: 400, color: MUTED, lineHeight: 1.3, margin: 0, fontFamily: font.body, maxHeight: "2.7em", overflow: "hidden" }}>
            {headline}
          </p>
        )}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={ctaStyle(pal, font.body)}>{ctaText}</div>
          {logoUrl && <img src={logoUrl} style={{ height: 40, maxWidth: 160, objectFit: "contain" }} />}
        </div>
      </div>
    </div>
  );
}
