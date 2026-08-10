/**
 * Wrap template HTML in a full document with viewport meta, fonts, and base
 * styles for Puppeteer rendering.
 *
 * Fonts come in two layers. The inlined local family (base64, no network) is
 * always present and is the tail of every stack, so text ALWAYS sets in a real
 * typeface. Google Fonts links are optional on top for a brand kit that names
 * some other family — pass `externalFonts: []` to render fully offline, which
 * is what renderAd does on its retry when the font CDN is unreachable.
 *
 * @param {string} templateHtml - Inner HTML from ReactDOMServer
 * @param {Object} opts
 * @param {number} opts.width - Viewport width in px
 * @param {number} opts.height - Viewport height in px
 * @param {string[]} [opts.externalFonts] - Google Font family names to load
 * @param {string} [opts.inlineCss] - `@font-face` blocks to inline (base64)
 * @returns {string} Complete HTML document string
 */
export function wrapInDocument(templateHtml, { width, height, externalFonts = [], inlineCss = "" }) {
  const fontLinks = externalFonts
    .filter(Boolean)
    .map(
      (f) =>
        `<link href="https://fonts.googleapis.com/css2?family=${encodeURIComponent(f)}:wght@400;600;700;800;900&display=swap" rel="stylesheet">`
    )
    .join("\n");

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${fontLinks}
  <style>
    ${inlineCss}
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { width: ${width}px; height: ${height}px; overflow: hidden; }
    img { display: block; }
    /* An ad is a still frame. Anything mid-transition at screenshot time is a
       rendering bug, not a design choice. */
    *, *::before, *::after { animation: none !important; transition: none !important; }
  </style>
</head>
<body>${templateHtml}</body>
</html>`;
}
