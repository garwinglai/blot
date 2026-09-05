import { ImageResponse } from "next/og";
import { WORDMARK_DATA_URI } from "./wordmarkDataUri";

// Shared 1200x630 social-share card (Open Graph + Twitter). Cream paper
// background with the Blot wordmark centered, a one-line tagline, and a thin
// brand-gradient signature bar. Rendered by next/og (satori) using its
// built-in Noto Sans, so no font wiring is required.

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/png";

// Brand palette (src/app/globals.css)
const PAPER = "#faf8f5";
const INK = "#2a2a2e";
const SLATE = "#7d8791";

/**
 * @param {Object} [opts]
 * @param {string} [opts.headline]  replaces the tagline under the wordmark, at a
 *   larger size. ⚠️ USE IT ONLY FOR A PAGE MAKING A SPECIFIC CLAIM, not to
 *   restate the brand: the default card is the right one almost everywhere, and a
 *   site whose every share looks different has no share identity at all. /apply
 *   uses it because "$3,000 a month of ad spend" is the entire reason anyone
 *   forwards that link, and the generic tagline buries it.
 * @param {string} [opts.sub]  a second, quieter line under the headline.
 */
export function renderOgImage({ headline = null, sub = null } = {}) {
  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: PAPER,
          position: "relative",
        }}
      >
        {/* The wordmark shrinks when a headline is present. At 620px wide it is
            the subject of the card, which is right when the tagline is the only
            other thing on it and wrong when the card is carrying a real claim. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={WORDMARK_DATA_URI} width={headline ? 340 : 620} height={headline ? 105 : 191} alt="Blot" />
        {headline ? (
          <div
            style={{
              marginTop: 40,
              fontSize: 62,
              lineHeight: 1.15,
              color: INK,
              letterSpacing: "-0.02em",
              textAlign: "center",
              maxWidth: 940,
              display: "flex",
            }}
          >
            {headline}
          </div>
        ) : null}
        <div
          style={{
            marginTop: headline ? 24 : 36,
            fontSize: headline ? 30 : 34,
            color: SLATE,
            letterSpacing: "-0.01em",
            textAlign: "center",
            maxWidth: 900,
            display: "flex",
          }}
        >
          {sub || "AI creative strategist and media buyer"}
        </div>
        {/* Brand-gradient signature bar */}
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            width: "100%",
            height: 10,
            background:
              "linear-gradient(90deg, #795da5 0%, #bba8cf 35%, #F4A798 70%, #6FA388 100%)",
          }}
        />
      </div>
    ),
    { ...OG_SIZE }
  );
}
