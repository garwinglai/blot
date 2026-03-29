const MARGIN = 60;
const GAP = 24;

export default function SocialProofOverlay(props) {
  const { hookText, headline, supportingText, productImageUrl, logoUrl, brandColors, typography, dimensions } = props;
  const bc = brandColors || {};
  const tp = typography || {};
  const w = dimensions?.width || 1080;
  const h = dimensions?.height || 1080;
  const review = supportingText || hookText || "";

  return (
    <div style={{ width: w, height: h, position: "relative", overflow: "hidden", fontFamily: tp.headingFamily || "sans-serif" }}>
      {/* Full-bleed product image or gradient fallback */}
      {productImageUrl ? (
        <img src={productImageUrl} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
      ) : (
        <div style={{ position: "absolute", inset: 0, background: `linear-gradient(135deg, ${bc.primary || "#6366f1"}, ${bc.accent || "#a855f7"})` }} />
      )}

      {/* Dimming overlay for readability */}
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, transparent 30%, rgba(0,0,0,0.55) 100%)" }} />

      {/* Content layer */}
      <div style={{ position: "relative", zIndex: 1, width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", padding: MARGIN }}>
        {/* Frosted card */}
        <div style={{ background: "rgba(255,255,255,0.20)", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)", borderRadius: 16, padding: GAP, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 20, color: "#FFD700", letterSpacing: 2, margin: 0 }}>
            {"★★★★★"} <span style={{ color: "#fff", fontSize: 18, fontFamily: tp.bodyFamily || "sans-serif" }}>4.9</span>
          </div>
          <p style={{ fontSize: 22, fontWeight: 400, color: "#fff", lineHeight: 1.4, margin: 0, fontStyle: "italic", fontFamily: tp.bodyFamily || "sans-serif" }}>
            {`"${review}"`}
          </p>
          <p style={{ fontSize: 16, fontWeight: 600, color: "rgba(255,255,255,0.7)", margin: 0, fontFamily: tp.bodyFamily || "sans-serif" }}>
            — Verified Customer
          </p>
          <p style={{ fontSize: 32, fontWeight: 700, color: "#fff", lineHeight: 1.2, margin: 0 }}>
            {headline}
          </p>
        </div>

        {/* Logo bottom-right */}
        {logoUrl && (
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: GAP }}>
            <img src={logoUrl} style={{ width: 40, height: 40, objectFit: "contain" }} />
          </div>
        )}
      </div>
    </div>
  );
}
