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

export function renderOgImage() {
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
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={WORDMARK_DATA_URI} width={620} height={191} alt="Blot" />
        <div
          style={{
            marginTop: 36,
            fontSize: 34,
            color: SLATE,
            letterSpacing: "-0.01em",
          }}
        >
          AI creative strategist and media buyer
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
