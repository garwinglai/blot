import { ImageResponse } from "next/og";
import { OG_SIZE, OG_CONTENT_TYPE } from "./tokens";
import { AgencyCard } from "./AgencyCard";
import { ClaimCard } from "./ClaimCard";

// The shared 1200x630 social-share card (Open Graph + Twitter). Rendered by
// next/og (satori) using its built-in Noto Sans, so no font wiring is required.
// ⚠️ satori has no faux-bold: with one weight loaded, fontWeight is a no-op.
// Hierarchy on these cards comes from size and colour, never from weight.

export { OG_SIZE, OG_CONTENT_TYPE };

/**
 * @param {Object} [opts]
 * @param {string} [opts.headline]  switches to the centred single-claim card.
 *   Read the warning on ClaimCard before reaching for it.
 * @param {string} [opts.sub]  the quieter line under that headline.
 */
export function renderOgImage({ headline = null, sub = null } = {}) {
  return new ImageResponse(
    headline ? <ClaimCard headline={headline} sub={sub} /> : <AgencyCard />,
    { ...OG_SIZE },
  );
}
