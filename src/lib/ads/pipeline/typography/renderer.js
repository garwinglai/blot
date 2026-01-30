/**
 * Typography Renderer
 *
 * SVG-based text rendering with full treatment support.
 * Converts typography decisions to rendered text images.
 */

import sharp from "sharp";
import { getGoogleFontsUrl, FONTS, getFontWithFallbacks, generateEmbeddedFontCSS } from "../fonts/library";

/**
 * Render typography to PNG buffer
 *
 * @param {Object} typography - Typography decisions from decisions.js
 * @param {Object} canvas - Canvas dimensions { width, height }
 * @returns {Promise<Object>} Rendered typography layers
 */
export async function renderTypography(typography, canvas) {
  console.log("[Typography Renderer] Starting render...");

  const { width, height } = canvas;
  const layers = [];

  // Collect all fonts needed
  const fontsUsed = collectFonts(typography);

  // Generate embedded font CSS (async - fetches and embeds fonts as base64)
  const fontStyleTag = await generateFontStyleTag(fontsUsed);

  // Render headline
  if (typography.headline) {
    const headlineSvg = renderHeadlineSvg(typography.headline, width, height, fontStyleTag);
    const headlineBuffer = await svgToBuffer(headlineSvg, width, height);

    layers.push({
      type: "headline",
      buffer: headlineBuffer,
      position: typography.headline.position || { x: 0, y: 0 },
      behindProduct: typography.headline.behindProduct || false,
      treatments: typography.headline.treatments || [],
    });
  }

  // Render subhead
  if (typography.subhead && typography.subhead.text) {
    const subheadSvg = renderSubheadSvg(typography.subhead, width, height, fontStyleTag);
    const subheadBuffer = await svgToBuffer(subheadSvg, width, height);

    layers.push({
      type: "subhead",
      buffer: subheadBuffer,
      position: typography.subhead.position || { x: 0, y: 0 },
    });
  }

  // Render CTA
  if (typography.cta && typography.cta.text) {
    const ctaSvg = renderCtaSvg(typography.cta, fontStyleTag);
    const ctaBuffer = await svgToBuffer(ctaSvg);

    layers.push({
      type: "cta",
      buffer: ctaBuffer,
      position: typography.cta.position || { x: 0, y: 0 },
      isButton: !!typography.cta.background,
    });
  }

  // Render promo badge (e.g., "10% OFF")
  if (typography.promo && typography.promo.text && typography.promo.enabled !== false) {
    const promoSvg = renderPromoBadgeSvg(typography.promo, fontStyleTag);
    const promoBuffer = await svgToBuffer(promoSvg);

    layers.push({
      type: "promo",
      buffer: promoBuffer,
      position: typography.promo.position || { x: 0, y: 0 },
      zIndex: 10, // Promo badges should be on top
    });
    console.log(`[Typography Renderer] Rendered promo badge: "${typography.promo.text}"`);
  }

  console.log(`[Typography Renderer] Rendered ${layers.length} text layers`);

  return {
    layers,
    fontsUsed,
  };
}

/**
 * Collect all fonts used in typography decisions
 */
function collectFonts(typography) {
  const fonts = new Set();

  if (typography.headline?.lines) {
    typography.headline.lines.forEach((line) => {
      if (line.font) fonts.add(line.font);
    });
  }

  if (typography.subhead?.font) {
    fonts.add(typography.subhead.font);
  }

  if (typography.cta?.font) {
    fonts.add(typography.cta.font);
  }

  if (typography.promo?.font) {
    fonts.add(typography.promo.font);
  }

  return Array.from(fonts);
}

/**
 * Generate font style tag for SVG with embedded fonts
 *
 * CRITICAL: Sharp/libvips cannot fetch external URLs, so we embed fonts as base64.
 * This function is now async to allow font fetching.
 *
 * @param {string[]} fontNames - Array of font names to embed
 * @returns {Promise<string>} Style tag with embedded @font-face declarations
 */
async function generateFontStyleTag(fontNames) {
  if (fontNames.length === 0) return "";

  // Embed fonts as base64 so Sharp can render them
  const embeddedCSS = await generateEmbeddedFontCSS(fontNames);

  if (embeddedCSS) {
    return `<style>${embeddedCSS}</style>`;
  }

  // Fallback to @import URL (will fail in Sharp but works in browsers)
  console.warn("[Typography] Font embedding failed, falling back to @import URL");
  const googleFontsUrl = getGoogleFontsUrl(fontNames);
  const escapedUrl = googleFontsUrl.replace(/&/g, "&amp;");

  return `<style>
    @import url('${escapedUrl}');
  </style>`;
}

/**
 * Calculate text dimensions (approximate)
 * Moved here for use in calculateSafeLetterSpacing
 */
function measureTextInternal(text, fontSize, font) {
  // Approximate character width ratios
  const widthRatios = {
    condensed: 0.4,
    normal: 0.55,
    wide: 0.7,
  };

  // Determine font width type
  let widthType = "normal";
  if (font?.toLowerCase().includes("condensed")) {
    widthType = "condensed";
  } else if (font?.toLowerCase().includes("wide") || font?.toLowerCase().includes("extended")) {
    widthType = "wide";
  }

  const charWidth = fontSize * widthRatios[widthType];
  const textWidth = text.length * charWidth;

  return {
    width: textWidth,
    height: fontSize,
  };
}

/**
 * Parse letter-spacing value to pixels (internal)
 */
function parseLetterSpacingInternal(value, fontSize) {
  if (typeof value === "number") return value;
  if (!value || value === "0" || value === "normal") return 0;

  // Parse em values
  const emMatch = value.match(/^(-?[\d.]+)em$/);
  if (emMatch) {
    return parseFloat(emMatch[1]) * fontSize;
  }

  // Parse px values
  const pxMatch = value.match(/^(-?[\d.]+)px$/);
  if (pxMatch) {
    return parseFloat(pxMatch[1]);
  }

  return 0;
}

/**
 * TYPO-1: Calculate safe letter spacing that won't cause overflow
 * Adjusts wide letter spacing to fit within maxWidth constraint
 *
 * @param {string} text - The text content
 * @param {string|number} requestedSpacing - Requested letter spacing
 * @param {number} fontSize - Font size in pixels
 * @param {number} maxWidth - Maximum width constraint
 * @param {string} font - Font name for width estimation
 * @returns {{ spacing: number, adjusted: boolean, original: string|number }}
 */
function calculateSafeLetterSpacing(text, requestedSpacing, fontSize, maxWidth, font) {
  if (!text || !maxWidth) {
    return { spacing: parseLetterSpacingInternal(requestedSpacing, fontSize), adjusted: false };
  }

  const originalSpacing = parseLetterSpacingInternal(requestedSpacing, fontSize);

  // SAFETY: Minimum letter gap to prevent overlap (maximum compression allowed)
  const MIN_LETTER_GAP = -0.5; // Max compression: -0.5px per character gap

  // Measure approximate text width
  const { width: baseTextWidth } = measureTextInternal(text, fontSize, font);

  // Calculate total width with letter spacing
  // Letter spacing adds pixels between each character (text.length - 1 gaps)
  const gapCount = Math.max(0, text.length - 1);
  const totalWidth = baseTextWidth + gapCount * originalSpacing;

  // If within bounds, use requested spacing
  if (totalWidth <= maxWidth) {
    // Still enforce minimum floor even if within bounds
    let safeSpacing = originalSpacing;
    if (originalSpacing < 0) {
      safeSpacing = Math.max(MIN_LETTER_GAP, originalSpacing);
    }
    return { spacing: safeSpacing, adjusted: safeSpacing !== originalSpacing };
  }

  // Calculate maximum safe spacing that would fit
  const availableForSpacing = maxWidth - baseTextWidth;
  const maxSafeSpacing = gapCount > 0 ? availableForSpacing / gapCount : 0;

  // Determine safe spacing based on whether original was positive or negative
  let safeSpacing;
  if (originalSpacing >= 0) {
    // Positive spacing (wide): reduce toward 0 to fit
    safeSpacing = Math.min(originalSpacing, maxSafeSpacing);
  } else {
    // Negative spacing (tight): enforce minimum floor to prevent overlap
    safeSpacing = Math.max(MIN_LETTER_GAP, Math.min(originalSpacing, maxSafeSpacing));
  }

  // Final safety check: never let compression exceed 2% of font size
  const maxNegativeSpacing = fontSize * -0.02;
  if (safeSpacing < maxNegativeSpacing) {
    console.log(
      `[Typography] Clamping extreme negative spacing: ${safeSpacing.toFixed(1)}px → ${maxNegativeSpacing.toFixed(1)}px`
    );
    safeSpacing = maxNegativeSpacing;
  }

  if (safeSpacing !== originalSpacing) {
    console.log(
      `[Typography] Letter spacing adjusted for "${text.substring(0, 20)}...": ` +
      `${originalSpacing.toFixed(1)}px → ${safeSpacing.toFixed(1)}px to fit ${maxWidth}px width`
    );
  }

  return {
    spacing: safeSpacing,
    adjusted: safeSpacing !== originalSpacing,
    original: requestedSpacing,
    reason: "overflow_prevention",
  };
}

/**
 * Render headline as SVG
 * ENH-4: Now supports gradient fills for premium typography
 * TYPO-1: Now validates letter spacing to prevent overflow
 */
function renderHeadlineSvg(headline, canvasWidth, canvasHeight, fontStyleTag) {
  const { lines, position, stacked } = headline;

  // Return empty SVG instead of empty string to avoid svgToBuffer errors
  if (!lines || lines.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasWidth}" height="${canvasHeight}"></svg>`;
  }

  const posX = position?.x || 40;
  let posY = position?.y || 100;

  // TYPO-1: Calculate maxWidth for letter spacing validation
  const maxWidth = position?.maxWidth || (canvasWidth - posX - 40);

  let textElements = "";
  let gradientDefs = ""; // ENH-4: Collect gradient definitions

  for (const line of lines) {
    const {
      text,
      font = "Inter",
      fontWeight = 700,
      fontSize = 48,
      color = "#FFFFFF",
      letterSpacing = "0",
      lineHeight = 1,
      shadow,
      outline,
      gradient, // ENH-4: Support for gradient fills
    } = line;

    // Build filter for shadow if needed
    let filterId = "";
    let filterDef = "";
    if (shadow) {
      filterId = `shadow-${Math.random().toString(36).substr(2, 9)}`;
      filterDef = `
        <filter id="${filterId}" x="-50%" y="-50%" width="200%" height="200%">
          <feDropShadow dx="${shadow.x || 0}" dy="${shadow.y || 4}" stdDeviation="${(shadow.blur || 20) / 3}" flood-color="${shadow.color || "rgba(0,0,0,0.3)"}"/>
        </filter>`;
    }

    // Build stroke for outline
    let strokeAttr = "";
    let fillAttr = `fill="${color}"`;

    // ENH-4: Handle gradient fills
    if (gradient && gradient.colors && gradient.colors.length >= 2) {
      const gradientId = `gradient-${Math.random().toString(36).substr(2, 9)}`;
      const direction = gradient.direction || "vertical";

      // Direction to SVG coordinates
      const gradientCoords = {
        vertical: { x1: "0%", y1: "0%", x2: "0%", y2: "100%" },
        horizontal: { x1: "0%", y1: "0%", x2: "100%", y2: "0%" },
        diagonal: { x1: "0%", y1: "0%", x2: "100%", y2: "100%" },
        "diagonal-reverse": { x1: "100%", y1: "0%", x2: "0%", y2: "100%" },
      };
      const coords = gradientCoords[direction] || gradientCoords.vertical;

      // Generate gradient stops
      const stops = gradient.colors.map((c, i) => {
        const offset = (i / (gradient.colors.length - 1)) * 100;
        return `<stop offset="${offset}%" stop-color="${c}"/>`;
      }).join("\n          ");

      gradientDefs += `
        <linearGradient id="${gradientId}" x1="${coords.x1}" y1="${coords.y1}" x2="${coords.x2}" y2="${coords.y2}">
          ${stops}
        </linearGradient>`;

      fillAttr = `fill="url(#${gradientId})"`;
    } else if (outline) {
      strokeAttr = `stroke="${outline.color || color}" stroke-width="${outline.width || 2}"`;
      fillAttr = `fill="${outline.fill || "none"}"`;
    }

    // TYPO-1: Calculate safe letter spacing that won't cause overflow
    const safeSpacing = calculateSafeLetterSpacing(text, letterSpacing, fontSize, maxWidth, font);
    const tracking = safeSpacing.spacing;

    // TYPO-3: Use font with system fallbacks in case Google Fonts fail to load
    const fontFamily = getFontWithFallbacks(font);

    // FIX: Add baseline offset - SVG y coordinate is the text baseline, not top
    // Ascender height is approximately 85% of fontSize for most fonts
    // This ensures text positioned at y=100 has its TOP at 100, not its baseline
    const baselineOffset = fontSize * 0.85;
    const adjustedY = posY + baselineOffset;

    textElements += `
      ${filterDef}
      <text
        x="${posX}"
        y="${adjustedY}"
        font-family="${fontFamily}"
        font-weight="${fontWeight}"
        font-size="${fontSize}"
        ${fillAttr}
        ${strokeAttr}
        letter-spacing="${tracking}"
        ${filterId ? `filter="url(#${filterId})"` : ""}
      >${escapeXml(text)}</text>
    `;

    // Move Y position for next line
    posY += fontSize * lineHeight;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasWidth}" height="${canvasHeight}">
    ${fontStyleTag}
    <defs>${gradientDefs}</defs>
    ${textElements}
  </svg>`;
}

/**
 * Render subhead as SVG
 * TYPO-1: Now validates letter spacing to prevent overflow
 */
function renderSubheadSvg(subhead, canvasWidth, canvasHeight, fontStyleTag) {
  const {
    text,
    font = "Inter",
    fontWeight = 400,
    fontSize = 24,
    color = "#FFFFFF",
    letterSpacing = "0",
    position,
  } = subhead;

  const posX = position?.x || 40;
  const posY = position?.y || 200;

  // TYPO-1: Calculate safe letter spacing that won't cause overflow
  const maxWidth = position?.maxWidth || (canvasWidth - posX - 40);
  const safeSpacing = calculateSafeLetterSpacing(text, letterSpacing, fontSize, maxWidth, font);
  const tracking = safeSpacing.spacing;

  // TYPO-3: Use font with system fallbacks
  const fontFamily = getFontWithFallbacks(font);

  // FIX: Add baseline offset - SVG y coordinate is the text baseline, not top
  const baselineOffset = fontSize * 0.85;
  const adjustedY = posY + baselineOffset;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasWidth}" height="${canvasHeight}">
    ${fontStyleTag}
    <text
      x="${posX}"
      y="${adjustedY}"
      font-family="${fontFamily}"
      font-weight="${fontWeight}"
      font-size="${fontSize}"
      fill="${color}"
      letter-spacing="${tracking}"
    >${escapeXml(text)}</text>
  </svg>`;
}

/**
 * Render CTA as SVG (with optional button background)
 * TYPO-3: Now uses font fallbacks
 */
function renderCtaSvg(cta, fontStyleTag) {
  const {
    text,
    font = "Inter",
    fontWeight = 600,
    fontSize = 18,
    color = "#FFFFFF",
    background,
    padding = { x: 24, y: 12 },
    borderRadius = 8,
  } = cta;

  // Calculate button dimensions
  const textWidth = text.length * fontSize * 0.6; // Approximate
  const buttonWidth = textWidth + padding.x * 2;
  const buttonHeight = fontSize + padding.y * 2;

  let buttonElement = "";
  if (background) {
    buttonElement = `<rect
      x="0"
      y="0"
      width="${buttonWidth}"
      height="${buttonHeight}"
      rx="${borderRadius}"
      fill="${background}"
    />`;
  }

  const textY = fontSize + padding.y - 4; // Adjust for baseline

  // TYPO-3: Use font with system fallbacks
  const fontFamily = getFontWithFallbacks(font);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${buttonWidth}" height="${buttonHeight}">
    ${fontStyleTag}
    ${buttonElement}
    <text
      x="${padding.x}"
      y="${textY}"
      font-family="${fontFamily}"
      font-weight="${fontWeight}"
      font-size="${fontSize}"
      fill="${color}"
    >${escapeXml(text)}</text>
  </svg>`;
}

/**
 * Render promo badge as SVG (e.g., "10% OFF", "SALE", etc.)
 * Supports circle, rectangle, and ribbon styles
 */
function renderPromoBadgeSvg(promo, fontStyleTag) {
  const {
    text,
    emphasis, // The key number/percent to highlight
    font = "Inter",
    fontWeight = 800,
    fontSize = 24,
    color = "#FFFFFF",
    background = "#FF0000", // Default red for promos
    style = "circle", // "circle" | "rectangle" | "ribbon"
    padding = 20,
  } = promo;

  // Use font with system fallbacks
  const fontFamily = getFontWithFallbacks(font);

  // Calculate badge dimensions based on text
  const textLength = text.length;
  const baseSize = Math.max(fontSize * 3, textLength * fontSize * 0.5 + padding * 2);

  let badgeElement = "";
  let textElement = "";
  let svgWidth = baseSize;
  let svgHeight = baseSize;

  if (style === "circle") {
    const radius = baseSize / 2;
    svgWidth = baseSize;
    svgHeight = baseSize;

    badgeElement = `<circle
      cx="${radius}"
      cy="${radius}"
      r="${radius - 2}"
      fill="${background}"
      stroke="#FFFFFF"
      stroke-width="2"
    />`;

    // For circle, we may need to split text if it has emphasis
    if (emphasis && text.includes(emphasis)) {
      const emphasisSize = fontSize * 1.5;
      const restText = text.replace(emphasis, "").trim();

      textElement = `
        <text
          x="${radius}"
          y="${radius - 5}"
          text-anchor="middle"
          dominant-baseline="middle"
          font-family="${fontFamily}"
          font-weight="${fontWeight}"
          font-size="${emphasisSize}"
          fill="${color}"
        >${escapeXml(emphasis)}</text>
        <text
          x="${radius}"
          y="${radius + emphasisSize * 0.5}"
          text-anchor="middle"
          dominant-baseline="middle"
          font-family="${fontFamily}"
          font-weight="${fontWeight - 100}"
          font-size="${fontSize * 0.7}"
          fill="${color}"
        >${escapeXml(restText)}</text>
      `;
    } else {
      textElement = `<text
        x="${radius}"
        y="${radius}"
        text-anchor="middle"
        dominant-baseline="middle"
        font-family="${fontFamily}"
        font-weight="${fontWeight}"
        font-size="${fontSize}"
        fill="${color}"
      >${escapeXml(text)}</text>`;
    }
  } else if (style === "rectangle") {
    const rectWidth = textLength * fontSize * 0.6 + padding * 2;
    const rectHeight = fontSize + padding;
    svgWidth = rectWidth;
    svgHeight = rectHeight;

    badgeElement = `<rect
      x="0"
      y="0"
      width="${rectWidth}"
      height="${rectHeight}"
      rx="4"
      fill="${background}"
    />`;

    textElement = `<text
      x="${rectWidth / 2}"
      y="${rectHeight / 2 + fontSize * 0.35}"
      text-anchor="middle"
      font-family="${fontFamily}"
      font-weight="${fontWeight}"
      font-size="${fontSize}"
      fill="${color}"
    >${escapeXml(text)}</text>`;
  } else if (style === "ribbon") {
    const ribbonWidth = textLength * fontSize * 0.6 + padding * 2;
    const ribbonHeight = fontSize + padding;
    const tailSize = 10;
    svgWidth = ribbonWidth + tailSize;
    svgHeight = ribbonHeight;

    // Ribbon shape with pointed end
    badgeElement = `<polygon
      points="0,0 ${ribbonWidth},0 ${ribbonWidth + tailSize},${ribbonHeight / 2} ${ribbonWidth},${ribbonHeight} 0,${ribbonHeight}"
      fill="${background}"
    />`;

    textElement = `<text
      x="${ribbonWidth / 2}"
      y="${ribbonHeight / 2 + fontSize * 0.35}"
      text-anchor="middle"
      font-family="${fontFamily}"
      font-weight="${fontWeight}"
      font-size="${fontSize}"
      fill="${color}"
    >${escapeXml(text)}</text>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${svgWidth}" height="${svgHeight}">
    ${fontStyleTag}
    ${badgeElement}
    ${textElement}
  </svg>`;
}

/**
 * Render curved text as SVG
 * TYPO-3: Now uses font fallbacks
 */
export function renderCurvedTextSvg(text, options = {}) {
  const {
    font = "Inter",
    fontWeight = 700,
    fontSize = 48,
    color = "#FFFFFF",
    curveType = "arc", // "arc" | "wave" | "circle"
    curveRadius = 200,
    startAngle = 180,
    canvasWidth = 500,
    canvasHeight = 300,
  } = options;

  const pathId = `curve-${Math.random().toString(36).substr(2, 9)}`;
  let pathD = "";

  if (curveType === "arc") {
    // Arc from left to right
    const startX = 50;
    const endX = canvasWidth - 50;
    const midX = canvasWidth / 2;
    const midY = curveRadius;
    pathD = `M ${startX},${canvasHeight / 2} Q ${midX},${midY} ${endX},${canvasHeight / 2}`;
  } else if (curveType === "wave") {
    // Gentle wave
    const startX = 50;
    const endX = canvasWidth - 50;
    const amplitude = 30;
    pathD = `M ${startX},${canvasHeight / 2} C ${canvasWidth * 0.25},${canvasHeight / 2 - amplitude} ${canvasWidth * 0.5},${canvasHeight / 2 + amplitude} ${endX},${canvasHeight / 2}`;
  } else if (curveType === "circle") {
    // Circular text
    const cx = canvasWidth / 2;
    const cy = canvasHeight / 2;
    pathD = `M ${cx - curveRadius},${cy} A ${curveRadius},${curveRadius} 0 0,1 ${cx + curveRadius},${cy}`;
  }

  // TYPO-3: Use font with system fallbacks
  const fontFamily = getFontWithFallbacks(font);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasWidth}" height="${canvasHeight}">
    <defs>
      <path id="${pathId}" d="${pathD}" fill="none"/>
    </defs>
    <text
      font-family="${fontFamily}"
      font-weight="${fontWeight}"
      font-size="${fontSize}"
      fill="${color}"
    >
      <textPath href="#${pathId}" startOffset="50%" text-anchor="middle">
        ${escapeXml(text)}
      </textPath>
    </text>
  </svg>`;
}

/**
 * Render text with reflection
 * TYPO-3: Now uses font fallbacks
 */
export function renderTextWithReflection(text, options = {}) {
  const {
    font = "Inter",
    fontWeight = 700,
    fontSize = 72,
    color = "#FFFFFF",
    reflectionOpacity = 0.2,
    canvasWidth = 500,
    canvasHeight = 200,
  } = options;

  const textY = fontSize;
  const reflectionY = textY + fontSize + 10;

  // TYPO-3: Use font with system fallbacks
  const fontFamily = getFontWithFallbacks(font);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasWidth}" height="${canvasHeight}">
    <defs>
      <linearGradient id="reflectionFade" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="white" stop-opacity="${reflectionOpacity}"/>
        <stop offset="100%" stop-color="white" stop-opacity="0"/>
      </linearGradient>
      <mask id="reflectionMask">
        <rect x="0" y="${textY + 10}" width="100%" height="${fontSize}" fill="url(#reflectionFade)"/>
      </mask>
    </defs>

    <!-- Original text -->
    <text
      x="50%"
      y="${textY}"
      text-anchor="middle"
      font-family="${fontFamily}"
      font-weight="${fontWeight}"
      font-size="${fontSize}"
      fill="${color}"
    >${escapeXml(text)}</text>

    <!-- Reflection -->
    <g transform="translate(0, ${reflectionY + fontSize}) scale(1, -1)" mask="url(#reflectionMask)">
      <text
        x="50%"
        y="0"
        text-anchor="middle"
        font-family="${fontFamily}"
        font-weight="${fontWeight}"
        font-size="${fontSize}"
        fill="${color}"
      >${escapeXml(text)}</text>
    </g>
  </svg>`;
}

/**
 * Convert SVG string to PNG buffer using Sharp
 *
 * Uses higher DPI (150) for sharper text rendering, then resizes
 * back to target dimensions. This gives us quality without dimension mismatch.
 */
async function svgToBuffer(svgString, width, height) {
  try {
    const svgBuffer = Buffer.from(svgString);

    // Use higher density for sharper text rendering
    // density: 150 means 150/72 = ~2.08x scale during rasterization
    const options = { density: 150 };

    let pipeline = sharp(svgBuffer, options).png();

    // CRITICAL: Resize back to target dimensions after high-DPI render
    // Without this, a 1080x1080 SVG at 150 DPI becomes ~2250x2250 PNG
    if (width && height) {
      pipeline = pipeline.resize(width, height, {
        fit: "fill", // Exact dimensions, no aspect ratio preservation needed (it's already correct)
        kernel: "lanczos3", // High-quality downscaling for sharp text
      });
    }

    const pngBuffer = await pipeline.toBuffer();
    return pngBuffer;
  } catch (error) {
    console.error("[Typography Renderer] SVG conversion failed:", error.message);
    // Return transparent placeholder
    return await sharp({
      create: {
        width: width || 100,
        height: height || 100,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .png()
      .toBuffer();
  }
}

/**
 * Escape XML special characters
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
 * Calculate text dimensions (approximate) - exported version
 */
export function measureText(text, fontSize, font) {
  return measureTextInternal(text, fontSize, font);
}

/**
 * Calculate size needed for equal-width lines
 */
export function calculateEqualWidthSizes(lines, targetWidth, baseSize) {
  return lines.map((line) => {
    const text = line.text || "";
    const measured = measureText(text, baseSize, line.font);
    const scale = targetWidth / measured.width;
    const adjustedSize = Math.round(baseSize * scale);

    return {
      ...line,
      fontSize: Math.min(adjustedSize, baseSize * 3), // Cap at 3x base
    };
  });
}
