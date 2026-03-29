import { createElement } from "react";
import { getBrowser } from "./browserPool";
import { wrapInDocument } from "./htmlDocument";
import { getTemplate } from "@/components/features/ads/templates";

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

  // Collect font families for Google Fonts loading
  const fonts = [
    typography?.headingFamily,
    typography?.bodyFamily,
  ].filter((f) => f && f !== "Inter" && f !== "sans-serif");

  // Always load Inter as fallback
  const allFonts = ["Inter", ...fonts];

  const fullHtml = wrapInDocument(templateHtml, {
    width,
    height,
    fonts: allFonts,
  });

  // Render in Puppeteer
  const browser = await getBrowser();
  const page = await browser.newPage();

  try {
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    await page.setContent(fullHtml, {
      waitUntil: "networkidle0",
      timeout: 15000,
    });
    const buffer = await page.screenshot({
      type: "png",
      clip: { x: 0, y: 0, width, height },
    });
    return Buffer.from(buffer);
  } finally {
    await page.close();
  }
}
