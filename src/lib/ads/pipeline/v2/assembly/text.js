/**
 * SVG Text Rendering
 *
 * Renders headline / subhead as full-canvas SVG overlays.
 * Text position + alignment is baked into the SVG so the resulting
 * buffer composites at (0,0) with no offset.
 *
 * No LLM decisions — font, size, color all come from the CreativeSpec.
 */

import sharp from "sharp";
import { getGoogleFontsUrl, getFontWithFallbacks } from "../../fonts/library";
import { TYPO } from "../config";

// ─── Helpers ────────────────────────────────────────────────────────

/**
 * Escape XML special characters.
 * @param {string} text
 */
function escapeXml(text) {
  if (!text) return "";
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Derive SVG text-anchor + x from a template anchor string.
 *
 *   "top-center"  → { textAnchor: "middle", x: canvasWidth/2 }
 *   "top-left"    → { textAnchor: "start",  x: padding }
 *   "center"      → { textAnchor: "middle", x: canvasWidth/2 }
 *   "bottom-right" → { textAnchor: "end",   x: canvasWidth - padding }
 */
function deriveAlignment(anchor, fallbackX, canvasWidth) {
  if (!anchor) return { textAnchor: "start", alignX: fallbackX };
  const parts = anchor.split("-");
  const hAlign = parts[parts.length - 1];
  switch (hAlign) {
    case "center":
      return { textAnchor: "middle", alignX: Math.round(canvasWidth / 2) };
    case "right":
      return { textAnchor: "end", alignX: canvasWidth - fallbackX };
    default:
      return { textAnchor: "start", alignX: fallbackX };
  }
}

/**
 * Build <style> block that loads Google Fonts.
 * Uses CDATA to keep & chars from breaking XML.
 */
function fontStyleTag(fontNames) {
  if (!fontNames.length) return "";
  const url = getGoogleFontsUrl(fontNames);
  return `<style><![CDATA[@import url('${url}');]]></style>`;
}

/**
 * Convert an SVG string to a PNG buffer at canvas dimensions.
 */
async function svgToBuffer(svgString, width, height) {
  try {
    return await sharp(Buffer.from(svgString), { density: TYPO.svgDensity })
      .resize(width, height, { fit: "fill" })
      .png()
      .toBuffer();
  } catch (err) {
    console.error("[Text] SVG conversion failed:", err.message);
    // Return transparent placeholder
    return sharp({
      create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    }).png().toBuffer();
  }
}

// ─── Public API ─────────────────────────────────────────────────────

/**
 * Render headline text to a full-canvas PNG buffer.
 *
 * @param {Object} opts
 * @param {string} opts.text
 * @param {string} opts.font
 * @param {string} opts.color
 * @param {string} opts.emphasisWord — word to render in emphasisColor
 * @param {string} opts.emphasisColor
 * @param {Object} opts.region — template region { x, y, maxWidth, anchor }
 * @param {{ width: number, height: number }} opts.canvas
 * @returns {Promise<Buffer>}
 */
/**
 * @param {Object} opts
 * @param {string} opts.text
 * @param {string} opts.font
 * @param {string} opts.color
 * @param {string} opts.emphasisWord — word to render in emphasisColor
 * @param {string} opts.emphasisColor
 * @param {boolean} [opts.shadow=false] — use strong shadow (for lifestyle backgrounds)
 * @param {Object} opts.region — template region { x, y, maxWidth, anchor }
 * @param {{ width: number, height: number }} opts.canvas
 * @returns {Promise<Buffer>}
 */
export async function renderHeadline({
  text,
  font = "Inter",
  color = "#FFFFFF",
  emphasisWord,
  emphasisColor,
  shadow = false,
  region,
  canvas,
}) {
  const { width, height } = canvas;
  const posX = Math.round(region.x * width);
  const posY = Math.round(region.y * height);
  const { textAnchor, alignX } = deriveAlignment(region.anchor, posX, width);

  const fontSize = clampFontSize(width * TYPO.headlineSizeRatio);
  const fontFamily = getFontWithFallbacks(font);
  const fonts = fontStyleTag([font]);

  // Build shadow filter — stronger for lifestyle backgrounds
  const filterId = "headShadow";
  const shadowOpacity = shadow ? 0.7 : 0.35;
  const shadowBlur = shadow ? 10 : 6;
  const filterDef = `<filter id="${filterId}" x="-20%" y="-20%" width="140%" height="140%">
    <feDropShadow dx="0" dy="3" stdDeviation="${shadowBlur}" flood-color="rgba(0,0,0,${shadowOpacity})"/>
  </filter>`;

  // If emphasis word, split text into spans with different colors
  let textContent;
  if (emphasisWord && text.includes(emphasisWord)) {
    // Simple approach: render as two tspans on same line
    const before = text.substring(0, text.indexOf(emphasisWord));
    const after = text.substring(text.indexOf(emphasisWord) + emphasisWord.length);
    textContent = `<tspan fill="${escapeXml(color)}">${escapeXml(before)}</tspan><tspan fill="${escapeXml(emphasisColor || color)}">${escapeXml(emphasisWord)}</tspan><tspan fill="${escapeXml(color)}">${escapeXml(after)}</tspan>`;
  } else {
    textContent = escapeXml(text);
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    ${fonts}
    <defs>${filterDef}</defs>
    <text
      x="${alignX}"
      y="${posY}"
      text-anchor="${textAnchor}"
      dominant-baseline="hanging"
      font-family="${fontFamily}"
      font-weight="${TYPO.headlineWeight}"
      font-size="${fontSize}"
      fill="${color}"
      filter="url(#${filterId})"
    >${textContent}</text>
  </svg>`;

  return svgToBuffer(svg, width, height);
}

/**
 * Render subhead text to a full-canvas PNG buffer.
 *
 * @param {Object} opts
 * @param {string} opts.text
 * @param {string} opts.font
 * @param {string} opts.color
 * @param {boolean} [opts.shadow=false] — use shadow (for lifestyle backgrounds)
 * @param {Object} opts.region
 * @param {{ width: number, height: number }} opts.canvas
 */
export async function renderSubhead({
  text,
  font = "Inter",
  color = "#FFFFFF",
  shadow = false,
  region,
  canvas,
}) {
  const { width, height } = canvas;
  const posX = Math.round(region.x * width);
  const posY = Math.round(region.y * height);
  const { textAnchor, alignX } = deriveAlignment(region.anchor, posX, width);

  const fontSize = clampFontSize(width * TYPO.subheadSizeRatio);
  const fontFamily = getFontWithFallbacks(font);
  const fonts = fontStyleTag([font]);

  const shadowOpacity = shadow ? 0.6 : 0.25;
  const shadowBlur = shadow ? 8 : 4;
  const filterDef = `<filter id="subShadow" x="-20%" y="-20%" width="140%" height="140%">
    <feDropShadow dx="0" dy="2" stdDeviation="${shadowBlur}" flood-color="rgba(0,0,0,${shadowOpacity})"/>
  </filter>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    ${fonts}
    <defs>${filterDef}</defs>
    <text
      x="${alignX}"
      y="${posY}"
      text-anchor="${textAnchor}"
      dominant-baseline="hanging"
      font-family="${fontFamily}"
      font-weight="${TYPO.subheadWeight}"
      font-size="${fontSize}"
      fill="${color}"
      filter="url(#subShadow)"
    >${escapeXml(text)}</text>
  </svg>`;

  return svgToBuffer(svg, width, height);
}

/** Clamp font size to configured min/max */
function clampFontSize(size) {
  return Math.max(TYPO.minFontSize, Math.min(TYPO.maxFontSize, Math.round(size)));
}
