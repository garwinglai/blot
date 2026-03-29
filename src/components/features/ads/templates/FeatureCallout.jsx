const MARGIN = 60;
const GAP = 28;

function hookSize(text) {
  if (!text) return 48;
  if (text.length > 80) return 40;
  if (text.length < 20) return 72;
  return 64;
}

function Pill({ label, brandColors }) {
  return (
    <div style={{ background: brandColors?.primary || "#6366f1", color: "#fff", fontSize: 18, fontWeight: 600, padding: "10px 20px", borderRadius: 20, whiteSpace: "nowrap" }}>
      {label}
    </div>
  );
}

export default function FeatureCallout(props) {
  const { hookText, headline, ctaText, productImageUrl, logoUrl, brandColors, typography, dimensions, supportingText } = props;
  const bc = brandColors || {};
  const tp = typography || {};
  const w = dimensions?.width || 1080;
  const h = dimensions?.height || 1080;

  const features = (supportingText || hookText || "").split(/[,•|]/).map(s => s.trim()).filter(Boolean).slice(0, 4);
  const leftPills = features.slice(0, 2);
  const rightPills = features.slice(2, 4);

  return (
    <div style={{ width: w, height: h, background: bc.background || "#fff", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: MARGIN, fontFamily: tp.headingFamily || "sans-serif", overflow: "hidden" }}>
      <p style={{ fontSize: 40, fontWeight: 700, color: bc.text || "#111", lineHeight: 1.15, margin: 0 }}>{headline}</p>

      {/* Product + pills row */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: GAP, flex: 1, padding: `${GAP}px 0` }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12, alignItems: "flex-end" }}>
          {leftPills.map((f, i) => <Pill key={i} label={f} brandColors={bc} />)}
        </div>
        {productImageUrl ? (
          <img src={productImageUrl} style={{ width: "40%", maxHeight: "80%", objectFit: "contain" }} />
        ) : (
          <div style={{ width: "40%", height: "60%", borderRadius: 16, background: `linear-gradient(135deg, ${bc.primary || "#6366f1"}, ${bc.accent || "#a855f7"})` }} />
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: 12, alignItems: "flex-start" }}>
          {rightPills.map((f, i) => <Pill key={i} label={f} brandColors={bc} />)}
        </div>
      </div>

      <p style={{ fontSize: 24, fontWeight: 400, color: bc.text || "#555", lineHeight: 1.3, margin: 0, fontFamily: tp.bodyFamily || "sans-serif", marginBottom: GAP }}>
        {hookText}
      </p>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ background: bc.primary || "#111", color: "#fff", fontSize: 24, fontWeight: 700, padding: "16px 32px", borderRadius: 12, fontFamily: tp.bodyFamily || "sans-serif" }}>{ctaText}</div>
        {logoUrl && <img src={logoUrl} style={{ width: 40, height: 40, objectFit: "contain" }} />}
      </div>
    </div>
  );
}
