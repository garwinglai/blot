const MARGIN = 60;
const GAP = 28;

function hookSize(text) {
  if (!text) return 48;
  if (text.length > 80) return 40;
  if (text.length < 20) return 72;
  return 64;
}

export default function BoldHookProduct(props) {
  const { hookText, headline, ctaText, productImageUrl, logoUrl, brandColors, typography, dimensions } = props;
  const bc = brandColors || {};
  const tp = typography || {};
  const w = dimensions?.width || 1080;
  const h = dimensions?.height || 1080;

  return (
    <div style={{ width: w, height: h, background: bc.background || "#fff", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: MARGIN, fontFamily: tp.headingFamily || "sans-serif", position: "relative", overflow: "hidden" }}>
      {/* Hook section with gradient overlay */}
      <div style={{ position: "relative", zIndex: 1 }}>
        <div style={{ position: "absolute", top: -MARGIN, left: -MARGIN, right: -MARGIN, height: "200%", background: `linear-gradient(180deg, ${bc.primary || "#333"}99 0%, transparent 100%)`, zIndex: -1 }} />
        <p style={{ fontSize: hookSize(hookText), fontWeight: 800, color: "#fff", lineHeight: 1.1, margin: 0, maxHeight: "3.3em", overflow: "hidden" }}>
          {hookText}
        </p>
      </div>

      {/* Product image */}
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", flex: 1, padding: `${GAP}px 0` }}>
        {productImageUrl ? (
          <img src={productImageUrl} style={{ maxWidth: "50%", maxHeight: "100%", objectFit: "contain" }} />
        ) : (
          <div style={{ width: "50%", height: "60%", borderRadius: 16, background: `linear-gradient(135deg, ${bc.primary || "#6366f1"}, ${bc.accent || "#a855f7"})` }} />
        )}
      </div>

      {/* Bottom: headline + CTA + logo */}
      <div style={{ display: "flex", flexDirection: "column", gap: GAP }}>
        <p style={{ fontSize: 32, fontWeight: 700, color: bc.text || "#111", lineHeight: 1.2, margin: 0, fontFamily: tp.headingFamily || "sans-serif" }}>
          {headline}
        </p>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ background: bc.primary || "#111", color: "#fff", fontSize: 24, fontWeight: 700, padding: "16px 32px", borderRadius: 12, fontFamily: tp.bodyFamily || "sans-serif" }}>
            {ctaText}
          </div>
          {logoUrl && <img src={logoUrl} style={{ width: 40, height: 40, objectFit: "contain" }} />}
        </div>
      </div>
    </div>
  );
}
