import { MARGIN, GAP, palette, fonts, fitSize, hasImage, ctaStyle, MUTED } from "./shared";

/** Pull the number out of a stat line: "40% fewer tickets" → 40% + the rest. */
function splitStat(raw) {
  const text = raw || "";
  const match = text.match(/(\d[\d,.]*\s*(?:%|x|×)?)/i);
  if (!match) return { number: text.slice(0, 14), caption: text.slice(14).trim() };
  return { number: match[1].trim(), caption: text.replace(match[1], "").trim().slice(0, 70) };
}

/**
 * The number IS the ad. One statistic at display size, the claim under it.
 *
 * The stat used to be filled with a gradient clipped to the text, which is the
 * single most recognisable "AI made this" move in the whole set and also the
 * most fragile: gradient text depends on -webkit-background-clip surviving the
 * screenshot, so a rendering difference turns the headline invisible. It is a
 * flat brand colour now, which is both on-bar and impossible to break.
 *
 * Needs no product photo by construction, which makes it the strongest layout
 * for SaaS and services.
 */
export default function StatHero(props) {
  const { hookText, headline, ctaText, supportingText, productImageUrl, logoUrl, brandColors, typography, dimensions } = props;
  const pal = palette(brandColors);
  const font = fonts(typography);
  const w = dimensions?.width || 1080;
  const h = dimensions?.height || 1080;
  const { number, caption } = splitStat(supportingText || hookText);
  const withImage = hasImage(productImageUrl);

  return (
    <div style={{ width: w, height: h, background: pal.background, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: MARGIN, fontFamily: font.heading, overflow: "hidden" }}>
      {/* The message is ONE group: number, caption, claim. Splitting the claim
          into the bottom block left two disconnected islands with a dead band
          between them, and vertically centring the stat parked it at ~45% height
          with nothing above it. Top-anchored and grouped reads as a poster.
          Without a product the number also gets the whole frame, so it scales up
          hard — a stat ad fails by being polite, not by being loud. */}
      <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "flex-start", gap: 16 }}>
        <p style={{
          fontSize: withImage
            ? fitSize(number, { max: 240, min: 150, longAt: 6, shortAt: 4 })
            : fitSize(number, { max: 400, min: 220, longAt: 6, shortAt: 4 }),
          fontWeight: 800, lineHeight: 0.86, margin: 0, color: pal.accent, letterSpacing: "-0.05em",
        }}>
          {number}
        </p>
        {caption && (
          <p style={{ fontSize: fitSize(caption, { max: 54, min: 36 }), fontWeight: 500, color: pal.text, lineHeight: 1.2, margin: 0, fontFamily: font.body, letterSpacing: "-0.02em", maxHeight: "2.6em", overflow: "hidden" }}>
            {caption}
          </p>
        )}
        {headline && headline !== caption && (
          <p style={{ fontSize: fitSize(headline, { max: 36, min: 28 }), fontWeight: 400, color: MUTED, lineHeight: 1.3, margin: 0, fontFamily: font.body, maxHeight: "3.9em", overflow: "hidden" }}>
            {headline}
          </p>
        )}
      </div>

      {withImage && (
        <div style={{ display: "flex", justifyContent: "flex-start", padding: `${GAP}px 0` }}>
          <img src={productImageUrl} style={{ maxWidth: "34%", maxHeight: 220, objectFit: "contain" }} />
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={ctaStyle(pal, font.body)}>{ctaText}</div>
        {logoUrl && <img src={logoUrl} style={{ height: 40, maxWidth: 160, objectFit: "contain" }} />}
      </div>
    </div>
  );
}
