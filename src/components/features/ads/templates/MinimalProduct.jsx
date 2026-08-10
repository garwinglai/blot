import { MARGIN, palette, fonts, fitSize, hasImage, MUTED } from "./shared";

/**
 * The quiet one: product centered, one line of type, nothing else.
 *
 * With no product photo this becomes a pure statement ad — the headline set
 * large and centered on a clean field. That is the honest version of "minimal",
 * and it is a far better use of the frame than the rounded gradient rectangle
 * that used to stand in for the missing product.
 */
export default function MinimalProduct(props) {
  const { headline, hookText, productImageUrl, logoUrl, brandColors, typography, dimensions } = props;
  const pal = palette(brandColors);
  const font = fonts(typography);
  const w = dimensions?.width || 1080;
  const h = dimensions?.height || 1080;
  const withImage = hasImage(productImageUrl);
  const statement = headline || hookText;

  return (
    <div style={{ width: w, height: h, background: pal.background, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: MARGIN, fontFamily: font.heading, overflow: "hidden" }}>
      <div style={{ display: "flex", justifyContent: "flex-start" }}>
        {logoUrl && <img src={logoUrl} style={{ height: 40, maxWidth: 160, objectFit: "contain" }} />}
      </div>

      {withImage ? (
        <>
          <div style={{ display: "flex", justifyContent: "center", alignItems: "center", flex: 1 }}>
            <img src={productImageUrl} style={{ maxWidth: "78%", maxHeight: "78%", objectFit: "contain" }} />
          </div>
          <p style={{ fontSize: fitSize(statement, { max: 36, min: 26 }), fontWeight: 400, color: MUTED, lineHeight: 1.35, margin: 0, textAlign: "center", fontFamily: font.body }}>
            {statement}
          </p>
        </>
      ) : (
        // No product: the sentence IS the ad. Set it large, centered, with real
        // optical margin, and let the whitespace do the work.
        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center" }}>
          <p style={{ fontSize: fitSize(statement, { max: 116, min: 60 }), fontWeight: 700, color: pal.text, lineHeight: 1.08, margin: 0, textAlign: "center", letterSpacing: "-0.03em", maxHeight: "5em", overflow: "hidden" }}>
            {statement}
          </p>
        </div>
      )}

      {/* Balances the logo row so the composition is not top-heavy. */}
      <div style={{ height: 40 }} />
    </div>
  );
}
