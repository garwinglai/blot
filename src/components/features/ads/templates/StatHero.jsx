const MARGIN = 60;
const GAP = 28;

export default function StatHero(props) {
  const { hookText, headline, ctaText, supportingText, productImageUrl, logoUrl, brandColors, typography, dimensions } = props;
  const bc = brandColors || {};
  const tp = typography || {};
  const w = dimensions?.width || 1080;
  const h = dimensions?.height || 1080;

  // Extract stat from supportingText or hookText — use first chunk before newline/period
  const rawStat = supportingText || hookText || "";
  const statMatch = rawStat.match(/(\d[\d,.]*%?)/);
  const statNumber = statMatch ? statMatch[1] : rawStat.slice(0, 12);
  const statCaption = rawStat.replace(statNumber, "").trim().slice(0, 60);

  return (
    <div style={{ width: w, height: h, background: bc.background || "#fff", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: MARGIN, fontFamily: tp.headingFamily || "sans-serif", overflow: "hidden" }}>
      {/* Giant stat */}
      <div>
        <p style={{ fontSize: 128, fontWeight: 900, lineHeight: 1, margin: 0, background: `linear-gradient(135deg, ${bc.primary || "#6366f1"}, ${bc.secondary || "#818cf8"})`, WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text" }}>
          {statNumber}
        </p>
        {statCaption && (
          <p style={{ fontSize: 32, fontWeight: 400, color: bc.text || "#444", lineHeight: 1.3, margin: "8px 0 0", fontFamily: tp.bodyFamily || "sans-serif" }}>
            {statCaption}
          </p>
        )}
      </div>

      {/* Small product badge */}
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", padding: `${GAP}px 0` }}>
        {productImageUrl ? (
          <img src={productImageUrl} style={{ maxWidth: "30%", maxHeight: "25%", objectFit: "contain" }} />
        ) : (
          <div style={{ width: "30%", height: 100, borderRadius: 12, background: `linear-gradient(135deg, ${bc.primary || "#6366f1"}, ${bc.secondary || "#818cf8"})` }} />
        )}
      </div>

      {/* Headline + CTA + logo */}
      <div style={{ display: "flex", flexDirection: "column", gap: GAP }}>
        <p style={{ fontSize: 32, fontWeight: 700, color: bc.text || "#111", lineHeight: 1.2, margin: 0 }}>{headline}</p>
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
