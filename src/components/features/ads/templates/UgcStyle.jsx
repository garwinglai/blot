const MARGIN = 60;
const GAP = 24;

export default function UgcStyle(props) {
  const { hookText, headline, productImageUrl, logoUrl, brandColors, typography, dimensions } = props;
  const bc = brandColors || {};
  const tp = typography || {};
  const w = dimensions?.width || 1080;
  const h = dimensions?.height || 1080;

  const frameInset = MARGIN;
  const frameW = w - frameInset * 2;
  const frameH = h - frameInset * 2 - 60; // room for headline below

  return (
    <div style={{ width: w, height: h, background: bc.background || "#f5f5f5", display: "flex", flexDirection: "column", padding: frameInset, gap: GAP, fontFamily: tp.headingFamily || "sans-serif", overflow: "hidden" }}>
      {/* Phone frame */}
      <div style={{ width: frameW, flex: 1, border: "2px solid rgba(0,0,0,0.1)", borderRadius: 24, overflow: "hidden", display: "flex", flexDirection: "column", background: "#fff" }}>
        {/* Social header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 16px", borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 28, height: 28, borderRadius: 14, background: bc.primary || "#6366f1" }} />
            <span style={{ fontSize: 14, fontWeight: 600, color: bc.text || "#333", fontFamily: tp.bodyFamily || "sans-serif" }}>@customer_review</span>
          </div>
          <span style={{ fontSize: 18, color: "#e74c6f" }}>&#9829;</span>
        </div>

        {/* Product image area */}
        <div style={{ flex: 1, display: "flex", justifyContent: "center", alignItems: "center", overflow: "hidden" }}>
          {productImageUrl ? (
            <img src={productImageUrl} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <div style={{ width: "100%", height: "100%", background: `linear-gradient(135deg, ${bc.primary || "#6366f1"}, ${bc.accent || "#a855f7"})` }} />
          )}
        </div>

        {/* Hook text inside frame */}
        <div style={{ padding: "12px 16px" }}>
          <p style={{ fontSize: 20, fontWeight: 400, color: bc.text || "#333", lineHeight: 1.3, margin: 0, fontFamily: tp.bodyFamily || "sans-serif" }}>
            {hookText}
          </p>
        </div>
      </div>

      {/* Headline + logo below frame */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <p style={{ fontSize: 28, fontWeight: 700, color: bc.text || "#111", margin: 0 }}>{headline}</p>
        {logoUrl && <img src={logoUrl} style={{ width: 40, height: 40, objectFit: "contain" }} />}
      </div>
    </div>
  );
}
