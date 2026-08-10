import { createElement } from "react";
import { getBrowser } from "./browserPool";
import { wrapInDocument } from "./htmlDocument";
import { inlineFontCss } from "./renderFonts";
import { getTemplate } from "@/components/features/ads/templates";

// Enough for a font CDN on a good day, short enough that a bad one doesn't eat
// the request budget before the offline retry gets its turn.
const CONTENT_TIMEOUT_MS = 8000;

// Never sent to Google Fonts: these resolve locally (or are our own inlined
// face), so asking a CDN for them is a guaranteed 404 that still costs a
// round trip and can trip networkidle0.
const GENERIC_FAMILIES = new Set([
  "sans-serif", "serif", "monospace", "cursive", "fantasy",
  "system-ui", "-apple-system", "ui-sans-serif", "ui-serif", "ui-monospace",
  "blot sans",
]);

/**
 * Render an ad template to a PNG buffer.
 *
 * Takes a VariationSpec, renders the React template to static HTML
 * via ReactDOMServer, wraps it in a full document with fonts/styles,
 * loads it in Puppeteer, and screenshots to a PNG buffer.
 *
 * @param {Object} spec - VariationSpec
 * @param {string} spec.templateKey - Key matching a registered template
 * @param {{ width: number, height: number }} spec.dimensions - Output size
 * @param {Object} [spec.typography] - Font configuration
 * @param {string} [spec.typography.headingFamily] - Heading font family
 * @param {string} [spec.typography.bodyFamily] - Body font family
 * @returns {Promise<Buffer>} PNG image buffer
 */
export async function renderAd(spec) {
  const { templateKey, dimensions, typography } = spec;
  const { width, height } = dimensions;

  const Template = getTemplate(templateKey);
  if (!Template) throw new Error(`Unknown template: ${templateKey}`);

  // Dynamic import to avoid Next.js flagging react-dom/server in client bundles
  const { renderToStaticMarkup } = await import("react-dom/server");
  const element = createElement(Template, spec);
  const templateHtml = renderToStaticMarkup(element);

  // Google Fonts is an ENHANCEMENT for brand-kit families we don't ship. The
  // inlined local face (below) is what guarantees real type, so this list is
  // allowed to fail. Named families only — the generic stack needs no download.
  const externalFonts = [typography?.headingFamily, typography?.bodyFamily]
    .flatMap((f) => String(f || "").split(","))
    .map((f) => f.trim().replace(/^["']|["']$/g, ""))
    .filter((f) => f && !GENERIC_FAMILIES.has(f.toLowerCase()));

  const inlineCss = inlineFontCss();
  const buildHtml = (fonts) => wrapInDocument(templateHtml, { width, height, externalFonts: fonts, inlineCss });

  const browser = await getBrowser();
  const page = await browser.newPage();

  try {
    await page.setViewport({ width, height, deviceScaleFactor: 1 });

    // Try with the CDN, then fall back to a fully offline document. Without the
    // retry an unreachable font host doesn't degrade the ad, it loses it.
    try {
      await page.setContent(buildHtml(externalFonts), {
        waitUntil: "networkidle0",
        timeout: CONTENT_TIMEOUT_MS,
      });
    } catch (err) {
      console.warn(`[renderAd] external fonts unavailable (${err.message}) — rendering offline`);
      await page.setContent(buildHtml([]), {
        waitUntil: "domcontentloaded",
        timeout: CONTENT_TIMEOUT_MS,
      });
    }

    // Webfonts paint asynchronously. Screenshotting before they settle captures
    // the fallback face, which is the silent-wrong-font bug this whole path
    // exists to prevent.
    await page.evaluate(() => document.fonts.ready);

    const buffer = await page.screenshot({
      type: "png",
      clip: { x: 0, y: 0, width, height },
    });
    return Buffer.from(buffer);
  } finally {
    await page.close();
  }
}
