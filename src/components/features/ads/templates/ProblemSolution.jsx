const MARGIN = 60;
const GAP = 24;

function hookSize(text) {
  if (!text) return 48;
  if (text.length > 80) return 40;
  if (text.length < 20) return 72;
  return 64;
}

export default function ProblemSolution(props) {
  const { hookText, headline, ctaText, productImageUrl, logoUrl, brandColors, typography, dimensions } = props;
  const bc = brandColors || {};
  const tp = typography || {};
  const w = dimensions?.width || 1080;
  const h = dimensions?.height || 1080;
  const halfH = h / 2;

  const sectionStyle = { width: "100%", height: halfH, display: "flex", flexDirection: "column", justifyContent: "center", padding: `${GAP}px ${MARGIN}px`, gap: 16, boxSizing: "border-box" };

  return (
    <div style={{ width: w, height: h, display: "flex", flexDirection: "column", fontFamily: tp.headingFamily || "sans-serif", overflow: "hidden" }}>
      {/* Top: Problem (muted) */}
      <div style={{ ...sectionStyle, background: bc.background || "#f0f0f0", filter: "grayscale(0.5)" }}>
        <p style={{ fontSize: 16, fontWeight: 700, color: "#aaa", textTransform: "uppercase", letterSpacing: 2, margin: 0 }}>The problem</p>
        <div style={{ width: 48, height: 48, borderRadius: 24, background: "#ddd", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24 }}>
          &#x2717;
        </div>
        <p style={{ fontSize: hookSize(hookText), fontWeight: 800, color: "#888", lineHeight: 1.2, margin: 0 }}>
          {hookText}
        </p>
      </div>

      {/* Bottom: Solution (vibrant) */}
      <div style={{ ...sectionStyle, background: bc.primary || "#6366f1" }}>
        <p style={{ fontSize: 16, fontWeight: 700, color: "rgba(255,255,255,0.6)", textTransform: "uppercase", letterSpacing: 2, margin: 0 }}>The solution</p>
        <div style={{ display: "flex", alignItems: "center", gap: GAP }}>
          {productImageUrl ? (
            <img src={productImageUrl} style={{ width: "35%", maxHeight: "70%", objectFit: "contain" }} />
          ) : (
            <div style={{ width: "35%", height: 100, borderRadius: 12, background: `linear-gradient(135deg, ${bc.secondary || "#818cf8"}, ${bc.accent || "#a855f7"})` }} />
          )}
          <p style={{ fontSize: 32, fontWeight: 700, color: "#fff", lineHeight: 1.2, margin: 0, flex: 1 }}>{headline}</p>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ background: "#fff", color: bc.primary || "#111", fontSize: 24, fontWeight: 700, padding: "16px 32px", borderRadius: 12, fontFamily: tp.bodyFamily || "sans-serif" }}>
            {ctaText}
          </div>
          {logoUrl && <img src={logoUrl} style={{ width: 40, height: 40, objectFit: "contain" }} />}
        </div>
      </div>
    </div>
  );
}
