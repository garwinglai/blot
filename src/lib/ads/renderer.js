/**
 * Canvas Compositing Renderer for Ad Generation V3
 * Server-side rendering using node-canvas
 *
 * This module composites:
 * 1. Programmatic gradient background
 * 2. Product image (with background removed)
 * 3. Typography layers (headline, subhead, CTA)
 * 4. Logo
 */

import { createCanvas, loadImage, registerFont as canvasRegisterFont } from "canvas";
import { join } from "path";
import {
  generateGradient,
  drawGradientBackground,
  getLuminance,
} from "./gradients.js";
import {
  getLayout,
  getFormatDimensions,
  calculatePositions,
  calculateTextWidth,
  SPACING,
} from "./layouts.js";
import {
  TYPOGRAPHY_TEMPLATES,
  calculateTypographySizes,
  getTextColors,
} from "./typography.js";

// =============================================================================
// FONT REGISTRATION
// =============================================================================

// Register Google Fonts (these need to be available on the system or bundled)
// In production, you'd want to download and bundle these fonts
const FONT_FAMILIES = [
  "Inter",
  "Bebas Neue",
  "Oswald",
  "Anton",
  "Playfair Display",
  "Cormorant Garamond",
  "Libre Baskerville",
  "Montserrat",
  "Poppins",
  "Nunito",
  "Quicksand",
  "Righteous",
  "Fredoka",
  "Lato",
  "DM Sans",
  "Open Sans",
];

// Track which fonts have been registered
const registeredFonts = new Set();

/**
 * Register a font from a local path
 * @param {string} fontFamily - Font family name
 * @param {string} fontPath - Path to font file
 */
export function registerFont(fontFamily, fontPath) {
  if (registeredFonts.has(fontFamily)) return;

  try {
    canvasRegisterFont(fontPath, { family: fontFamily });
    registeredFonts.add(fontFamily);
    console.log(`[Renderer] Registered font: ${fontFamily}`);
  } catch (error) {
    console.warn(`[Renderer] Failed to register font ${fontFamily}:`, error.message);
  }
}

// =============================================================================
// TEXT RENDERING
// =============================================================================

/**
 * Draw text on canvas with proper styling
 * @param {CanvasRenderingContext2D} ctx - Canvas context
 * @param {string} text - Text content (may have \n line breaks)
 * @param {number} x - X position
 * @param {number} y - Y position
 * @param {Object} style - Typography style
 * @param {string} align - Text alignment (left, center, right)
 * @param {number} maxWidth - Maximum text width
 * @param {Object} colors - Text colors (primary, secondary, accent)
 */
function drawText(ctx, text, x, y, style, align, maxWidth, colors) {
  if (!text) return;

  // Set up font
  const fontSize = style.fontSize || 48;
  const fontWeight = style.fontWeight || 400;
  const fontFamily = style.fontFamily || "Inter";
  const lineHeight = style.lineHeight || 1.0;
  const letterSpacing = style.letterSpacing || "0";
  const transform = style.transform || "none";

  ctx.font = `${fontWeight} ${fontSize}px "${fontFamily}", sans-serif`;
  ctx.fillStyle = colors.primary;
  ctx.textAlign = align;
  ctx.textBaseline = "top";

  // Apply text transform
  let displayText = text;
  if (transform === "uppercase") {
    displayText = text.toUpperCase();
  }

  // Handle multi-line text
  const lines = displayText.split("\n");
  const lineHeightPx = fontSize * lineHeight;

  // Calculate total text block height for vertical centering if needed
  const totalHeight = lines.length * lineHeightPx;

  lines.forEach((line, index) => {
    const lineY = y + index * lineHeightPx;

    // Add text shadow for readability
    ctx.shadowColor = "rgba(0,0,0,0.3)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 2;

    ctx.fillText(line, x, lineY, maxWidth);
  });

  // Reset shadow
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
}

// =============================================================================
// IMAGE LOADING
// =============================================================================

/**
 * Load image from URL
 * @param {string} url - Image URL
 * @returns {Promise<Image|null>} Loaded image or null
 */
async function loadImageSafe(url) {
  if (!url) return null;

  try {
    const image = await loadImage(url);
    return image;
  } catch (error) {
    console.warn(`[Renderer] Failed to load image from ${url}:`, error.message);
    return null;
  }
}

/**
 * Draw product image with proper positioning
 * @param {CanvasRenderingContext2D} ctx - Canvas context
 * @param {Image} image - Loaded product image
 * @param {Object} position - Position config from layout
 */
function drawProductImage(ctx, image, position) {
  if (!image || !position) return;

  // Calculate dimensions maintaining aspect ratio
  const aspectRatio = image.width / image.height;
  let drawWidth, drawHeight;

  if (aspectRatio > 1) {
    // Wide image
    drawWidth = Math.min(position.maxWidth, image.width);
    drawHeight = drawWidth / aspectRatio;
    if (drawHeight > position.maxHeight) {
      drawHeight = position.maxHeight;
      drawWidth = drawHeight * aspectRatio;
    }
  } else {
    // Tall or square image
    drawHeight = Math.min(position.maxHeight, image.height);
    drawWidth = drawHeight * aspectRatio;
    if (drawWidth > position.maxWidth) {
      drawWidth = position.maxWidth;
      drawHeight = drawWidth / aspectRatio;
    }
  }

  // Calculate position (anchor is the center point)
  const drawX = position.anchorX - drawWidth / 2;
  const drawY = position.anchorY - drawHeight / 2;

  ctx.drawImage(image, drawX, drawY, drawWidth, drawHeight);
}

/**
 * Draw logo with proper positioning
 * @param {CanvasRenderingContext2D} ctx - Canvas context
 * @param {Image} logo - Loaded logo image
 * @param {Object} position - Position config from layout
 */
function drawLogo(ctx, logo, position) {
  if (!logo || !position) return;

  // Calculate dimensions maintaining aspect ratio
  const aspectRatio = logo.width / logo.height;
  let drawWidth = position.size;
  let drawHeight = drawWidth / aspectRatio;

  // Don't let logo get too tall
  if (drawHeight > position.size * 1.5) {
    drawHeight = position.size * 1.5;
    drawWidth = drawHeight * aspectRatio;
  }

  // Position from anchor point (x, y is the anchor)
  // Adjust based on position name
  const drawX = position.x - drawWidth / 2;
  const drawY = position.y - drawHeight / 2;

  ctx.drawImage(logo, drawX, drawY, drawWidth, drawHeight);
}

// =============================================================================
// MAIN RENDER FUNCTION
// =============================================================================

/**
 * Render complete ad to canvas buffer
 * @param {Object} options
 * @param {Object} options.copy - Generated copy (headline, subhead, cta)
 * @param {string} options.layoutKey - Layout template key
 * @param {string} options.format - Ad format (square, portrait, wide)
 * @param {string} options.typographyTemplate - Typography template key
 * @param {string} options.gradientType - Gradient type key
 * @param {Object} options.brandColors - Brand color palette
 * @param {string} options.productImageUrl - Product image URL (optional)
 * @param {string} options.logoUrl - Logo URL (optional)
 * @param {string} options.textColorScheme - "light" or "dark"
 * @returns {Promise<Buffer>} PNG buffer
 */
export async function renderAd({
  copy,
  layoutKey,
  format,
  typographyTemplate,
  gradientType,
  brandColors = {},
  productImageUrl,
  logoUrl,
  textColorScheme = "dark",
}) {
  // Get dimensions and layout
  const { width, height } = getFormatDimensions(format);
  const layout = getLayout(layoutKey);
  const positions = calculatePositions(layout, width, height);

  // Create canvas
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  console.log(`[Renderer] Creating ${width}x${height} ad with layout: ${layoutKey}`);

  // ==========================================================================
  // 1. DRAW GRADIENT BACKGROUND
  // ==========================================================================

  const gradient = generateGradient({
    gradientType: gradientType || layout.gradient,
    primaryColor: brandColors.primary || "#1a1a1a",
    secondaryColor: brandColors.secondary || null,
    intensity: 0.25,
  });

  drawGradientBackground(ctx, gradient, width, height);
  console.log("[Renderer] Background gradient drawn");

  // ==========================================================================
  // 2. DRAW PRODUCT IMAGE (if available)
  // ==========================================================================

  if (productImageUrl && positions.product) {
    const productImage = await loadImageSafe(productImageUrl);
    if (productImage) {
      drawProductImage(ctx, productImage, positions.product);
      console.log("[Renderer] Product image drawn");
    }
  }

  // ==========================================================================
  // 3. DRAW TEXT LAYERS
  // ==========================================================================

  // Get typography styles
  const typoTemplate = TYPOGRAPHY_TEMPLATES[typographyTemplate] || TYPOGRAPHY_TEMPLATES.modern_minimal;
  const typography = calculateTypographySizes(typoTemplate, height);

  // Determine text colors based on scheme
  const primaryColor = textColorScheme === "dark" ? "#FFFFFF" : "#1A1A1A";
  const secondaryColor = textColorScheme === "dark" ? "rgba(255,255,255,0.8)" : "rgba(0,0,0,0.7)";

  // Check accent color visibility - ensure sufficient contrast with background
  let accentColor = brandColors.accent || primaryColor;
  if (brandColors.accent) {
    const accentLuminance = getLuminance(brandColors.accent);
    // For dark backgrounds (dark text scheme = light text needed), accent must be bright enough
    // For light backgrounds (light text scheme = dark text needed), accent must be dark enough
    const MIN_CONTRAST_RATIO = 0.3; // Minimum luminance difference for readability

    if (textColorScheme === "dark") {
      // Dark background - need bright accent (luminance > 0.3)
      if (accentLuminance < MIN_CONTRAST_RATIO) {
        console.log(`[Renderer] Accent color ${brandColors.accent} too dark for dark background, using white`);
        accentColor = "#FFFFFF";
      }
    } else {
      // Light background - need dark accent (luminance < 0.7)
      if (accentLuminance > (1 - MIN_CONTRAST_RATIO)) {
        console.log(`[Renderer] Accent color ${brandColors.accent} too light for light background, using dark`);
        accentColor = "#1A1A1A";
      }
    }
  }

  const colors = {
    primary: primaryColor,
    secondary: secondaryColor,
    accent: accentColor,
  };

  // Calculate text width constraint
  const maxTextWidth = calculateTextWidth(layout, width);

  // Draw headline
  if (copy.headline && positions.text.headline) {
    drawText(
      ctx,
      copy.headline,
      positions.text.headline.x,
      positions.text.headline.y,
      typography.headline,
      positions.text.headline.align,
      maxTextWidth,
      colors
    );
    console.log("[Renderer] Headline drawn");
  }

  // Draw subhead
  if (copy.subhead && positions.text.subhead) {
    drawText(
      ctx,
      copy.subhead,
      positions.text.subhead.x,
      positions.text.subhead.y,
      typography.subhead,
      positions.text.subhead.align,
      maxTextWidth,
      { ...colors, primary: colors.secondary } // Slightly muted
    );
    console.log("[Renderer] Subhead drawn");
  }

  // Draw CTA
  if (copy.cta && positions.text.cta) {
    drawText(
      ctx,
      copy.cta,
      positions.text.cta.x,
      positions.text.cta.y,
      typography.cta,
      positions.text.cta.align,
      maxTextWidth,
      { ...colors, primary: colors.accent }
    );
    console.log("[Renderer] CTA drawn");
  }

  // ==========================================================================
  // 4. DRAW LOGO
  // ==========================================================================

  if (logoUrl && positions.logo) {
    const logo = await loadImageSafe(logoUrl);
    if (logo) {
      drawLogo(ctx, logo, positions.logo);
      console.log("[Renderer] Logo drawn");
    }
  }

  // ==========================================================================
  // 5. EXPORT
  // ==========================================================================

  const buffer = canvas.toBuffer("image/png");
  console.log(`[Renderer] Complete! Buffer size: ${buffer.length} bytes`);

  return buffer;
}

/**
 * Build layer configuration for editor (Konva)
 * Returns the same structure the editor expects
 * @param {Object} options - Same as renderAd
 * @returns {Array} Layer configuration for editor
 */
export function buildLayerConfig({
  copy,
  layoutKey,
  format,
  typographyTemplate,
  gradientType,
  brandColors,
  backgroundUrl, // Pre-rendered background URL
  productImageUrl,
  logoUrl,
  textColorScheme,
}) {
  const { width, height } = getFormatDimensions(format);
  const layout = getLayout(layoutKey);
  const positions = calculatePositions(layout, width, height);

  const typoTemplate = TYPOGRAPHY_TEMPLATES[typographyTemplate] || TYPOGRAPHY_TEMPLATES.modern_minimal;
  const typography = calculateTypographySizes(typoTemplate, height);

  const colors = {
    primary: textColorScheme === "dark" ? "#FFFFFF" : "#1A1A1A",
    secondary: textColorScheme === "dark" ? "rgba(255,255,255,0.8)" : "rgba(0,0,0,0.7)",
  };

  const layers = [];

  // Background layer (locked)
  layers.push({
    type: "image",
    name: "Background",
    src: backgroundUrl,
    z: 0,
    locked: true,
    x: 0,
    y: 0,
    width,
    height,
  });

  // Product image layer
  // anchorX/anchorY is the CENTER point where the product should be positioned
  // We pass this along and the KonvaEditor will calculate the actual x/y once image loads
  if (productImageUrl && positions.product) {
    layers.push({
      type: "image",
      name: "Product",
      src: productImageUrl,
      z: 1,
      // These are CENTER coordinates - KonvaEditor will offset based on image size
      anchorX: positions.product.anchorX,
      anchorY: positions.product.anchorY,
      maxWidth: positions.product.maxWidth,
      maxHeight: positions.product.maxHeight,
      // Flag to tell editor this needs centering
      centerOnAnchor: true,
    });
  }

  // Headline
  if (copy.headline && positions.text.headline) {
    layers.push({
      type: "text",
      name: "Headline",
      content: copy.headline,
      z: 2,
      x: positions.text.headline.x,
      y: positions.text.headline.y,
      align: positions.text.headline.align,
      style: {
        fontSize: typography.headline.fontSize,
        fontWeight: typography.headline.fontWeight,
        fontFamily: typography.headline.fontFamily,
        fill: colors.primary,
        textTransform: typography.headline.transform,
        lineHeight: typography.headline.lineHeight,
        letterSpacing: typography.headline.letterSpacing,
        shadowColor: "rgba(0,0,0,0.3)",
        shadowBlur: 4,
        shadowOffsetY: 2,
      },
    });
  }

  // Subhead
  if (copy.subhead && positions.text.subhead) {
    layers.push({
      type: "text",
      name: "Subhead",
      content: copy.subhead,
      z: 3,
      x: positions.text.subhead.x,
      y: positions.text.subhead.y,
      align: positions.text.subhead.align,
      style: {
        fontSize: typography.subhead.fontSize,
        fontWeight: typography.subhead.fontWeight,
        fontFamily: typography.subhead.fontFamily,
        fill: colors.secondary,
        lineHeight: typography.subhead.lineHeight,
        letterSpacing: typography.subhead.letterSpacing,
        shadowColor: "rgba(0,0,0,0.2)",
        shadowBlur: 2,
        shadowOffsetY: 1,
      },
    });
  }

  // CTA
  if (copy.cta && positions.text.cta) {
    layers.push({
      type: "text",
      name: "CTA",
      content: copy.cta,
      z: 4,
      x: positions.text.cta.x,
      y: positions.text.cta.y,
      align: positions.text.cta.align,
      style: {
        fontSize: typography.cta.fontSize,
        fontWeight: typography.cta.fontWeight,
        fontFamily: typography.cta.fontFamily,
        fill: brandColors?.accent || colors.primary,
        textTransform: typography.cta.transform,
        letterSpacing: typography.cta.letterSpacing,
        shadowColor: "rgba(0,0,0,0.2)",
        shadowBlur: 2,
        shadowOffsetY: 1,
        // CTA styling option: "plain", "underline", or "button"
        ctaStyle: typography.cta.style || "plain",
      },
    });
  }

  // Logo
  if (logoUrl && positions.logo) {
    layers.push({
      type: "image",
      name: "Logo",
      src: logoUrl,
      z: 5,
      x: positions.logo.x,
      y: positions.logo.y,
      width: positions.logo.size,
      height: "auto",
    });
  }

  return layers;
}
