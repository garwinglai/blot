import { MARGIN, GAP, palette, fonts, fitSize, hasImage, ctaStyle, contrastOn, MUTED, HAIRLINE } from "./shared";

/**
 * Claim plus the concrete attributes that back it.
 *
 * The features used to float as pills either side of the product, which needs a
 * product to sit between them. With no photo that collapsed into pills either
 * side of a purple rectangle. Now the features are a real list: rule-separated
 * rows that read top to bottom, which works identically with or without an
 * image and is easier to actually read at feed size.
 */
export default function FeatureCallout(props) {
  const { hookText, headline, ctaText, productImageUrl, logoUrl, brandColors, typography, dimensions, supportingText } = props;
  const pal = palette(brandColors);
  const font = fonts(typography);
  const w = dimensions?.width || 1080;
  const h = dimensions?.height || 1080;
  const withImage = hasImage(productImageUrl);

  const features = (supportingText || "")
    .split(/[,•|]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 4);

  return (
    <div style={{ width: w, height: h, background: pal.background, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: MARGIN, fontFamily: font.heading, overflow: "hidden" }}>
      <p style={{ fontSize: fitSize(headline, { max: 64, min: 40 }), fontWeight: 700, color: pal.text, lineHeight: 1.12, margin: 0, letterSpacing: "-0.025em", maxHeight: "3.4em", overflow: "hidden" }}>
        {headline}
      </p>

      <div style={{ display: "flex", alignItems: "center", gap: 48, flex: 1, padding: `${GAP}px 0` }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center" }}>
          {features.map((f, i) => (
            <div
              key={i}
              style={{
                display: "flex", alignItems: "center", gap: 18, padding: "22px 0",
                borderTop: i === 0 ? "none" : `1px solid ${HAIRLINE}`,
              }}
            >
              {/* A small solid marker, not an icon. It reads as structure rather
                  than as decoration, and it carries the brand colour. */}
              <div style={{ width: 12, height: 12, borderRadius: 6, background: pal.accent, flexShrink: 0 }} />
              <span style={{ fontSize: 30, fontWeight: 500, color: pal.text, fontFamily: font.body, lineHeight: 1.25 }}>
                {f}
              </span>
            </div>
          ))}
        </div>

        {withImage && (
          <img src={productImageUrl} style={{ width: "42%", maxHeight: "100%", objectFit: "contain" }} />
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: GAP }}>
        {hookText && hookText !== headline && (
          <p style={{ fontSize: 28, fontWeight: 400, color: MUTED, lineHeight: 1.3, margin: 0, fontFamily: font.body, maxHeight: "2.6em", overflow: "hidden" }}>
            {hookText}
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
