/**
 * Simple Overlay Pipeline
 *
 * Just: lifestyle photo + text overlay
 * No AI image generation, no compositing, no elements
 *
 * Steps:
 * 1. Get lifestyle photo from brand assets
 * 2. Generate copy (headline/subhead) using Claude
 * 3. Analyze photo to find good text placement area
 * 4. Render text with high contrast (shadow/stroke)
 * 5. Overlay text on photo using Sharp
 * 6. Save and return
 */

import sharp from "sharp";
import { v4 as uuidv4 } from "uuid";
import { selectPairing } from "./fonts/pairings";
import { generateEmbeddedFontCSS } from "./fonts/library";
import { createChatModel } from "@/lib/ai/models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { parseJsonFromResponse } from "./utils/jsonParser";

/**
 * Get canvas dimensions based on format
 */
function getCanvasDimensions(format) {
  const dimensions = {
    square: { width: 1080, height: 1080, aspect: "1:1" },
    portrait: { width: 1080, height: 1350, aspect: "4:5" },
    landscape: { width: 1200, height: 628, aspect: "1.91:1" },
  };
  return dimensions[format] || dimensions.square;
}

/**
 * Fetch image buffer from URL
 */
async function fetchImageBuffer(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to fetch image: ${response.status}`);
    }
    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } catch (error) {
    console.error("[SimpleOverlay] Failed to fetch image:", error.message);
    throw error;
  }
}

/**
 * Escape XML special characters for SVG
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
 * Get a simple layout for copy generation
 */
function getSimpleLayout(canvas) {
  return {
    headline: {
      x: 0.5,
      y: 0.15,
      max_width: 0.85,
      anchor: "top-center",
    },
    subhead: {
      x: 0.5,
      y: 0.85,
      max_width: 0.8,
      anchor: "bottom-center",
    },
  };
}

/**
 * Simple copy generation - just headline and subhead from brand info
 * No complex analysis, just direct Claude call with brand context
 */
async function generateSimpleCopy(brandKit, ad_goal, promo_text) {
  const model = createChatModel();

  const prompt = `You are writing short, punchy ad copy for a lifestyle photo overlay.

## Brand:
Name: ${brandKit.business_name || "Brand"}
Description: ${brandKit.value_proposition || "No description"}
Tagline: ${brandKit.tagline || "None"}
Tone: ${brandKit.voice?.tone || "professional"}

## Goal: ${ad_goal || "awareness"}

## Promo (if any): ${promo_text || "none"}

## RULES:
1. HEADLINE: 2-5 words MAX. Bold, punchy, memorable. NOT a sentence.
2. SUBHEAD: 5-12 words. Supports the headline.
3. Write for THIS BRAND'S voice, not generic marketing.

## Examples:
- "Your skin. Transformed."
- "Stop guessing. Start knowing."
- "Real results. Real fast."

## Output JSON:
{
  "headline": {
    "full_text": "the headline text",
    "emphasis_words": ["word to emphasize"]
  },
  "subhead": {
    "full_text": "the subhead text or null"
  }
}`;

  try {
    const response = await model.invoke([
      new SystemMessage("You are an expert copywriter. Output ONLY valid JSON."),
      new HumanMessage(prompt),
    ]);

    const copy = parseJsonFromResponse(response.content, "Simple copy");

    // Ensure structure
    if (!copy.headline) {
      copy.headline = { full_text: brandKit.tagline || brandKit.brand_name, emphasis_words: [] };
    }
    if (!copy.subhead) {
      copy.subhead = { full_text: null };
    }

    return copy;
  } catch (error) {
    console.error("[SimpleOverlay] Copy generation failed:", error.message);

    // Fallback copy
    return {
      headline: {
        full_text: brandKit.tagline || brandKit.business_name || "Discover More",
        emphasis_words: [brandKit.business_name || "More"],
      },
      subhead: {
        full_text: brandKit.value_proposition?.slice(0, 60) || null,
      },
    };
  }
}

/**
 * Run the simple overlay pipeline
 */
export async function runSimpleOverlay(params, supabase, userId) {
  const { brandKit, ad_goal, platform, format, promo_text } = params;
  const startTime = Date.now();

  console.log("[SimpleOverlay] Starting simple lifestyle + text overlay");

  // 1. Get lifestyle photo from brand assets
  const lifestylePhoto = selectLifestylePhoto(brandKit.assets);
  if (!lifestylePhoto) {
    throw new Error("No lifestyle photo found in brand assets. Please upload a lifestyle or hero image.");
  }
  console.log(`[SimpleOverlay] Using photo: ${lifestylePhoto.file_name}`);

  // 2. Get canvas dimensions
  const canvas = getCanvasDimensions(format);

  // 3. Generate copy (headline + subhead) - simple version without full analysis
  const copy = await generateSimpleCopy(brandKit, ad_goal, promo_text);
  console.log(`[SimpleOverlay] Generated copy: "${copy.headline.full_text}"`);

  // 4. Fetch and analyze photo
  const photoBuffer = await fetchImageBuffer(lifestylePhoto.public_url);
  const textPlacement = await analyzePhotoForTextPlacement(photoBuffer, canvas);

  // 5. Determine text color with high contrast
  const textColor = await getContrastingTextColor(photoBuffer, textPlacement, canvas);
  console.log(`[SimpleOverlay] Text color: ${textColor}`);

  // 6. Create text overlay SVG
  const fontPairing = selectPairing(brandKit, { energy_level: "moderate" });
  console.log(`[SimpleOverlay] Font: ${fontPairing.primary}`);
  const textSvg = await createTextOverlaySvg({
    copy,
    canvas,
    placement: textPlacement,
    textColor,
    font: fontPairing.primary,  // Fixed: was "headline", should be "primary"
    brandKit,
  });

  // 7. Fetch logo if available
  let logoBuffer = null;
  if (brandKit.logo_url) {
    try {
      logoBuffer = await fetchImageBuffer(brandKit.logo_url);
      console.log(`[SimpleOverlay] Logo loaded`);
    } catch (error) {
      console.warn(`[SimpleOverlay] Logo fetch failed:`, error.message);
    }
  }

  // 8. Composite: photo + text + logo
  const finalBuffer = await compositeSimple(photoBuffer, textSvg, canvas, logoBuffer);

  // 9. Save to storage
  const outputUrl = await saveToStorage(finalBuffer, supabase, userId, brandKit.id);

  const duration = Date.now() - startTime;
  console.log(`[SimpleOverlay] Completed in ${duration}ms`);

  return {
    image_url: outputUrl,
    width: canvas.width,
    height: canvas.height,
    mode: "simple_overlay",
    copy,
    lifestyle_photo: lifestylePhoto.file_name,
    duration_ms: duration,
  };
}

/**
 * Select best lifestyle photo from brand assets
 */
function selectLifestylePhoto(assets) {
  if (!assets || assets.length === 0) return null;

  // Priority: lifestyle > hero > product (non-logo)
  const lifestyle = assets.find(a => a.asset_category === "lifestyle");
  if (lifestyle) return lifestyle;

  const hero = assets.find(a => a.asset_category === "hero");
  if (hero) return hero;

  // Fallback to any non-logo image
  const nonLogo = assets.find(a => !a.is_logo && a.asset_category !== "logo");
  if (nonLogo) return nonLogo;

  return null;
}

/**
 * Analyze region complexity (standard deviation of pixel values)
 * Higher value = more detail = worse for text
 */
function analyzeRegionComplexity(data, width, height, startXRatio, startYRatio, widthRatio, heightRatio, channels) {
  const startX = Math.floor(startXRatio * width);
  const startY = Math.floor(startYRatio * height);
  const regionWidth = Math.floor(widthRatio * width);
  const regionHeight = Math.floor(heightRatio * height);

  let sum = 0;
  let sumSq = 0;
  let count = 0;

  for (let y = startY; y < startY + regionHeight && y < height; y++) {
    for (let x = startX; x < startX + regionWidth && x < width; x++) {
      const idx = (y * width + x) * channels;
      // Use grayscale approximation
      const gray = (data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114);
      sum += gray;
      sumSq += gray * gray;
      count++;
    }
  }

  if (count === 0) return 0;

  const mean = sum / count;
  const variance = (sumSq / count) - (mean * mean);
  return Math.sqrt(Math.max(0, variance)); // Standard deviation
}

/**
 * Use Claude Vision to analyze photo for optimal text placement
 * Returns smart layout decisions based on image content
 */
async function analyzePhotoWithVision(photoBuffer, canvas) {
  const { width, height } = canvas;

  try {
    // Create a smaller version for Claude Vision (faster, cheaper)
    const resizedBuffer = await sharp(photoBuffer)
      .resize(800, 800, { fit: "inside" })
      .jpeg({ quality: 80 })
      .toBuffer();

    // Convert to base64 for Claude Vision
    const base64Image = resizedBuffer.toString("base64");

    const model = createChatModel();  // Sonnet has good vision

    const response = await model.invoke([
      new SystemMessage(`You are analyzing a lifestyle/product photo for ad text placement.

Your job is to determine the BEST regions for placing headline and subhead text.

Analyze:
1. Where is the main subject/focal point? (avoid covering this)
2. Which areas have "negative space" (sky, solid colors, blur) good for text?
3. Where would text be most readable without obscuring important content?

Output ONLY valid JSON:
{
  "headline_position": "top" | "bottom",
  "subhead_position": "top" | "bottom" | "below_headline",
  "focal_point": "top" | "middle" | "bottom",
  "best_text_area": "top" | "bottom",
  "reasoning": "brief explanation"
}`),
      new HumanMessage({
        content: [
          { type: "text", text: "Analyze this photo for optimal ad text placement:" },
          {
            type: "image_url",
            image_url: { url: `data:image/jpeg;base64,${base64Image}` }
          }
        ]
      })
    ]);

    const result = parseJsonFromResponse(response.content, "Vision analysis");

    console.log(`[SimpleOverlay] Vision: headline=${result.headline_position}, subhead=${result.subhead_position}, focal=${result.focal_point}`);

    // Convert vision result to placement format
    const isHeadlineTop = result.headline_position === "top";
    const isSubheadTop = result.subhead_position === "top";

    return {
      x: 0.5,
      y: isHeadlineTop ? 0.15 : 0.85,
      anchor: isHeadlineTop ? "top-center" : "bottom-center",
      region: { row: isHeadlineTop ? 0 : 2, col: 1 },
      subheadPosition: isSubheadTop ? "top" : "bottom",
      visionAnalysis: result,
    };
  } catch (error) {
    console.warn(`[SimpleOverlay] Vision analysis failed, using fallback:`, error.message);
    return null;  // Will fall back to basic analysis
  }
}

/**
 * Analyze photo to find good text placement area
 * Uses Claude Vision for smart placement, with fallback to complexity analysis
 */
async function analyzePhotoForTextPlacement(photoBuffer, canvas) {
  const { width, height } = canvas;

  // Try Claude Vision first for smarter placement
  const visionResult = await analyzePhotoWithVision(photoBuffer, canvas);
  if (visionResult) {
    return visionResult;
  }

  // Fallback: Basic complexity analysis
  console.log(`[SimpleOverlay] Using fallback complexity analysis`);

  // Resize photo to canvas dimensions
  const resized = await sharp(photoBuffer)
    .resize(width, height, { fit: "cover" })
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Analyze image regions for "calmness" (low detail = good for text)
  // Divide into a 3x3 grid and find the calmest region
  const gridSize = 3;
  const regionScores = [];

  for (let row = 0; row < gridSize; row++) {
    for (let col = 0; col < gridSize; col++) {
      const score = analyzeRegionComplexity(
        resized.data,
        width, height,
        col / gridSize, row / gridSize,
        1 / gridSize, 1 / gridSize,
        resized.info.channels
      );
      regionScores.push({ row, col, score });
    }
  }

  // Sort by score (lower = calmer = better for text)
  regionScores.sort((a, b) => a.score - b.score);

  // Pick top or bottom rows preferentially (common text placement)
  const preferredRegions = regionScores.filter(r => r.row === 0 || r.row === 2);
  const bestRegion = preferredRegions[0] || regionScores[0];

  // Calculate text position (center of chosen region)
  const x = (bestRegion.col + 0.5) / gridSize;
  const y = (bestRegion.row + 0.5) / gridSize;

  console.log(`[SimpleOverlay] Best text region: row=${bestRegion.row}, col=${bestRegion.col}, complexity=${Math.round(bestRegion.score)}`);

  return {
    x,
    y,
    anchor: bestRegion.row === 0 ? "top-center" : "bottom-center",
    region: bestRegion,
    subheadPosition: bestRegion.row === 0 ? "bottom" : "top",  // Opposite of headline
  };
}

/**
 * Get contrasting text color based on photo background at text area
 */
async function getContrastingTextColor(photoBuffer, placement, canvas) {
  const { width, height } = canvas;

  try {
    // Resize to analyze
    const resized = await sharp(photoBuffer)
      .resize(width, height, { fit: "cover" })
      .toBuffer();

    // Calculate sample region around text placement
    const sampleWidth = Math.round(width * 0.4);
    const sampleHeight = Math.round(height * 0.2);
    const sampleX = Math.max(0, Math.round(placement.x * width - sampleWidth / 2));
    const sampleY = Math.max(0, Math.round(placement.y * height - sampleHeight / 2));

    // Clamp to image bounds
    const clampedX = Math.min(sampleX, width - sampleWidth);
    const clampedY = Math.min(sampleY, height - sampleHeight);

    const stats = await sharp(resized)
      .extract({
        left: Math.max(0, clampedX),
        top: Math.max(0, clampedY),
        width: Math.min(sampleWidth, width - clampedX),
        height: Math.min(sampleHeight, height - clampedY),
      })
      .stats();

    // Calculate luminance from RGB channels
    const r = stats.channels[0].mean;
    const g = stats.channels[1].mean;
    const b = stats.channels[2].mean;
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

    const isLightBackground = luminance > 0.5;
    console.log(`[SimpleOverlay] Background luminance: ${(luminance * 100).toFixed(0)}% (${isLightBackground ? "light" : "dark"})`);

    // Return high contrast color
    return isLightBackground ? "#1A1A1A" : "#FFFFFF";
  } catch (error) {
    console.warn("[SimpleOverlay] Failed to analyze background, defaulting to white:", error.message);
    return "#FFFFFF";
  }
}

/**
 * Wrap text into lines that fit within maxWidth
 * Returns array of lines
 */
function wrapText(text, maxCharsPerLine) {
  if (!text) return [];

  const words = text.split(/\s+/);
  const lines = [];
  let currentLine = "";

  for (const word of words) {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    if (testLine.length <= maxCharsPerLine) {
      currentLine = testLine;
    } else {
      if (currentLine) lines.push(currentLine);
      currentLine = word;
    }
  }
  if (currentLine) lines.push(currentLine);

  return lines;
}

/**
 * Extract brand colors from the nested branding.colors structure
 * Colors come in format: { primary: [{hex: "#xxx"}], secondary: [{hex: "#xxx"}] }
 */
function extractBrandColors(colorsData) {
  if (!colorsData) return { primary: null, secondary: null };

  // Handle nested structure from branding table
  if (colorsData.primary || colorsData.secondary) {
    const primary = colorsData.primary?.[0]?.hex || null;
    const secondary = colorsData.secondary?.[0]?.hex || null;
    return { primary, secondary };
  }

  // Handle flat array format (legacy)
  if (Array.isArray(colorsData)) {
    return {
      primary: colorsData[0] || null,
      secondary: colorsData[1] || null,
    };
  }

  return { primary: null, secondary: null };
}

/**
 * Derive a contrasting accent color when brand has no colors defined
 * Creates a vibrant accent that works with the text color
 */
function deriveAccentColor(textColor) {
  const isDarkText = textColor === "#1A1A1A" || textColor.toLowerCase().includes("1a1a1a");

  if (isDarkText) {
    // Dark text on light background - use a rich accent
    // Coral/salmon works well on light backgrounds
    return "#E85A4F";  // Warm coral
  } else {
    // White text on dark background - use a vibrant accent
    // Cyan/teal pops on dark backgrounds
    return "#00D4AA";  // Vibrant teal
  }
}

/**
 * Create text overlay as SVG with typography variety
 * - Hero word (last word) is BIGGER and in accent color
 * - Supporting words are smaller and in main text color
 * - Creates professional two-tone effect
 */
async function createTextOverlaySvg({ copy, canvas, placement, textColor, font, brandKit }) {
  const { width, height } = canvas;

  // Embed fonts for Sharp
  let fontCSS = "";
  try {
    fontCSS = await generateEmbeddedFontCSS([font]) || "";
  } catch (error) {
    console.warn("[SimpleOverlay] Font embedding failed, using system fonts:", error.message);
  }

  // Extract brand colors from nested structure
  const { primary: primaryColor, secondary: secondaryColor } = extractBrandColors(brandKit.colors);

  // Use secondary as accent (more vibrant), fallback to primary, then derive
  const accentColor = secondaryColor || primaryColor || deriveAccentColor(textColor);

  // Split headline into supporting text + hero word (last word)
  const headlineText = (copy.headline?.full_text || "").trim();
  const words = headlineText.split(/\s+/);
  const heroWord = words.length > 1 ? words.pop() : words[0];
  const supportingText = words.join(" ");

  // Calculate font sizes with DRAMATIC hierarchy
  const heroSize = Math.round(width * 0.12);        // 12% of width (~130px) - BIG hero word
  const supportingSize = Math.round(width * 0.05);  // 5% of width (~54px) - smaller supporting
  const subheadSize = Math.round(width * 0.032);    // 3.2% of width (~35px)

  // Safe margins from edges
  const margin = Math.round(width * 0.05);

  // Determine vertical placement based on analysis
  const isHeadlineTop = placement.region?.row === 0;
  // Subhead can be at opposite end (smart layout) or below headline
  const isSubheadAtBottom = placement.subheadPosition === "bottom";

  // Calculate Y positions
  const textX = Math.round(width / 2);
  let supportingY, heroY, subheadY;

  // Subhead text wrapping
  const maxSubheadChars = Math.floor((width - margin * 2) / (subheadSize * 0.5));
  const subheadLines = wrapText(copy.subhead?.full_text || "", maxSubheadChars);
  const subheadBlockHeight = subheadLines.length * subheadSize * 1.3;

  // Position headline (supporting + hero word)
  if (isHeadlineTop) {
    // Headline at top
    supportingY = margin + Math.round(height * 0.08);
    heroY = supportingY + supportingSize + Math.round(height * 0.01);
  } else {
    // Headline at bottom
    const bottomPad = margin + Math.round(height * 0.08);
    heroY = height - bottomPad - heroSize;
    supportingY = heroY - Math.round(height * 0.01) - supportingSize;
  }

  // Position subhead - can be at opposite end for smart layout
  if (subheadLines.length > 0) {
    if (isSubheadAtBottom) {
      // Subhead at bottom (smart layout: headline top, subhead bottom)
      const bottomPad = margin + Math.round(height * 0.08);
      subheadY = height - bottomPad - subheadBlockHeight;
    } else if (isHeadlineTop) {
      // Subhead below headline (traditional)
      subheadY = heroY + heroSize + Math.round(height * 0.03);
    } else {
      // Subhead at top (smart layout: headline bottom, subhead top)
      subheadY = margin + Math.round(height * 0.08);
    }
  } else {
    subheadY = 0;
  }

  // Ensure text doesn't go above margin
  supportingY = Math.max(margin, supportingY);

  // Determine shadow colors based on text color
  const isDarkText = textColor === "#1A1A1A" || textColor.toLowerCase().includes("1a1a1a");
  const shadowColor = isDarkText ? "rgba(255,255,255,0.95)" : "rgba(0,0,0,0.95)";
  const glowColor = isDarkText ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.5)";

  // Build subhead tspans
  const subheadTspans = subheadLines.map((line, i) => {
    const y = subheadY + (i * subheadSize * 1.3);
    return `<tspan x="${textX}" y="${y}">${escapeXml(line)}</tspan>`;
  }).join("\n    ");

  console.log(`[SimpleOverlay] Hero: "${heroWord}" (${heroSize}px, ${accentColor})`);
  console.log(`[SimpleOverlay] Supporting: "${supportingText}" (${supportingSize}px)`);
  console.log(`[SimpleOverlay] Layout: headline ${isHeadlineTop ? "top" : "bottom"}, subhead ${isSubheadAtBottom ? "bottom" : (isHeadlineTop ? "below headline" : "top")}`);

  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <filter id="textShadow" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="3" dy="3" stdDeviation="5" flood-color="${shadowColor}" flood-opacity="1"/>
      <feDropShadow dx="-2" dy="-2" stdDeviation="3" flood-color="${shadowColor}" flood-opacity="0.8"/>
      <feDropShadow dx="0" dy="0" stdDeviation="15" flood-color="${glowColor}" flood-opacity="0.7"/>
    </filter>
    <filter id="heroShadow" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="4" dy="4" stdDeviation="6" flood-color="${shadowColor}" flood-opacity="1"/>
      <feDropShadow dx="-2" dy="-2" stdDeviation="4" flood-color="${shadowColor}" flood-opacity="0.8"/>
      <feDropShadow dx="0" dy="0" stdDeviation="20" flood-color="${glowColor}" flood-opacity="0.8"/>
    </filter>
  </defs>
  <style>
    ${fontCSS}
    .supporting {
      font-family: '${font}', 'Inter', 'Helvetica Neue', Arial, sans-serif;
      font-size: ${supportingSize}px;
      font-weight: 400;
      fill: ${textColor};
      filter: url(#textShadow);
      letter-spacing: 0.08em;
    }
    .hero {
      font-family: '${font}', 'Inter', 'Helvetica Neue', Arial, sans-serif;
      font-size: ${heroSize}px;
      font-weight: 800;
      fill: ${accentColor};
      filter: url(#heroShadow);
      letter-spacing: -0.02em;
    }
    .subhead {
      font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif;
      font-size: ${subheadSize}px;
      font-weight: 500;
      fill: ${textColor};
      opacity: 0.95;
      filter: url(#textShadow);
    }
  </style>

  ${supportingText ? `
  <text x="${textX}" y="${supportingY}" text-anchor="middle" dominant-baseline="hanging" class="supporting">
    ${escapeXml(supportingText.toUpperCase())}
  </text>
  ` : ""}

  <text x="${textX}" y="${heroY}" text-anchor="middle" dominant-baseline="hanging" class="hero">
    ${escapeXml(heroWord.toUpperCase())}
  </text>

  ${subheadLines.length > 0 ? `
  <text text-anchor="middle" dominant-baseline="hanging" class="subhead">
    ${subheadTspans}
  </text>
  ` : ""}
</svg>`;

  return Buffer.from(svg);
}

/**
 * Simple composite: photo + text SVG + optional logo
 */
async function compositeSimple(photoBuffer, textSvg, canvas, logoBuffer = null) {
  const { width, height } = canvas;

  // Resize photo to canvas
  const resizedPhoto = await sharp(photoBuffer)
    .resize(width, height, { fit: "cover" })
    .png()
    .toBuffer();

  // Render text SVG to PNG
  const textPng = await sharp(textSvg)
    .png()
    .toBuffer();

  // Build composite layers
  const layers = [{ input: textPng, top: 0, left: 0 }];

  // Add logo if available (bottom-right corner, subtle)
  if (logoBuffer) {
    try {
      const logoSize = Math.round(width * 0.08);  // 8% of width
      const padding = Math.round(width * 0.03);   // 3% padding from edge

      const resizedLogo = await sharp(logoBuffer)
        .resize(logoSize, logoSize, {
          fit: "contain",
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        })
        .png()
        .toBuffer();

      layers.push({
        input: resizedLogo,
        left: width - logoSize - padding,   // Bottom-right
        top: height - logoSize - padding,
      });

      console.log(`[SimpleOverlay] Logo added (${logoSize}px, bottom-right)`);
    } catch (error) {
      console.warn(`[SimpleOverlay] Logo composite failed:`, error.message);
    }
  }

  // Composite all layers over photo
  const result = await sharp(resizedPhoto)
    .composite(layers)
    .png()
    .toBuffer();

  return result;
}

/**
 * Save buffer to Supabase storage
 */
async function saveToStorage(buffer, supabase, userId, brandingId) {
  const fileName = `simple_${uuidv4()}.png`;
  const filePath = `${userId}/${fileName}`;  // Match full pipeline path format

  const { error: uploadError } = await supabase.storage
    .from("ads")
    .upload(filePath, buffer, {
      contentType: "image/png",
      upsert: true,  // Match full pipeline
    });

  if (uploadError) {
    console.error("[SimpleOverlay] Upload failed:", uploadError.message);
    throw new Error(`Failed to upload image: ${uploadError.message}`);
  }

  // Get public URL
  const { data: { publicUrl } } = supabase.storage
    .from("ads")
    .getPublicUrl(filePath);

  console.log(`[SimpleOverlay] Saved to: ${filePath}`);
  console.log(`[SimpleOverlay] 🎨 IMAGE URL: ${publicUrl}`);

  return publicUrl;
}
