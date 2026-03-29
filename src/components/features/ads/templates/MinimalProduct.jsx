const MARGIN = 60;

export default function MinimalProduct(props) {
  const { headline, productImageUrl, logoUrl, brandColors, typography, dimensions } = props;
  const bc = brandColors || {};
  const tp = typography || {};
  const w = dimensions?.width || 1080;
  const h = dimensions?.height || 1080;

  return (
    <div style={{ width: w, height: h, background: bc.background || "#fafafa", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: MARGIN, fontFamily: tp.headingFamily || "sans-serif", overflow: "hidden" }}>
      {/* Logo top-left */}
      <div>
        {logoUrl && <img src={logoUrl} style={{ width: 40, height: 40, objectFit: "contain" }} />}
      </div>

      {/* Centered product image */}
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", flex: 1 }}>
        {productImageUrl ? (
          <img src={productImageUrl} style={{ maxWidth: "65%", maxHeight: "75%", objectFit: "contain" }} />
        ) : (
          <div style={{ width: "65%", height: "55%", borderRadius: 16, background: `linear-gradient(135deg, ${bc.primary || "#e2e8f0"}, ${bc.secondary || "#f1f5f9"})` }} />
        )}
      </div>

      {/* Subtle headline at bottom */}
      <p style={{ fontSize: 28, fontWeight: 300, color: bc.text || "#444", lineHeight: 1.3, margin: 0, textAlign: "center", fontFamily: tp.headingFamily || "sans-serif" }}>
        {headline}
      </p>
    </div>
  );
}
