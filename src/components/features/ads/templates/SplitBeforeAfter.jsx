const MARGIN = 60;
const GAP = 24;

function hookSize(text) {
  if (!text) return 48;
  if (text.length > 80) return 40;
  if (text.length < 20) return 72;
  return 64;
}

export default function SplitBeforeAfter(props) {
  const { hookText, headline, ctaText, supportingText, productImageUrl, logoUrl, brandColors, typography, dimensions } = props;
  const bc = brandColors || {};
  const tp = typography || {};
  const w = dimensions?.width || 1080;
  const h = dimensions?.height || 1080;

  const halfW = w / 2;
  const shared = { height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: MARGIN, gap: GAP };

  return (
    <div style={{ width: w, height: h, display: "flex", fontFamily: tp.headingFamily || "sans-serif", overflow: "hidden" }}>
      {/* Left: Before (muted) */}
      <div style={{ ...shared, width: halfW, background: bc.background || "#e5e5e5", filter: "grayscale(0.5)", opacity: 0.7 }}>
        <p style={{ fontSize: 18, fontWeight: 700, color: "#888", textTransform: "uppercase", letterSpacing: 2, margin: 0 }}>Before</p>
        <p style={{ fontSize: hookSize(hookText), fontWeight: 800, color: "#666", lineHeight: 1.15, margin: 0 }}>
          {hookText}
        </p>
        <p style={{ fontSize: 20, fontWeight: 400, color: "#999", margin: 0, fontFamily: tp.bodyFamily || "sans-serif" }}>
          {supportingText || "The old way doesn't work."}
        </p>
      </div>

      {/* Right: After (vibrant) */}
      <div style={{ ...shared, width: halfW, background: bc.primary || "#6366f1" }}>
        <p style={{ fontSize: 18, fontWeight: 700, color: "rgba(255,255,255,0.7)", textTransform: "uppercase", letterSpacing: 2, margin: 0 }}>After</p>
        {productImageUrl ? (
          <img src={productImageUrl} style={{ maxWidth: "80%", maxHeight: "40%", objectFit: "contain", alignSelf: "center" }} />
        ) : (
          <div style={{ width: "80%", height: "30%", borderRadius: 12, background: `linear-gradient(135deg, ${bc.secondary || "#818cf8"}, ${bc.accent || "#a855f7"})`, alignSelf: "center" }} />
        )}
        <p style={{ fontSize: 32, fontWeight: 700, color: "#fff", lineHeight: 1.2, margin: 0 }}>{headline}</p>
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
