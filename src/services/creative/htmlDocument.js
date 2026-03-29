/**
 * Wrap template HTML in a full document with viewport meta,
 * Google Fonts, and base styles for Puppeteer rendering.
 *
 * @param {string} templateHtml - Inner HTML from ReactDOMServer
 * @param {Object} opts
 * @param {number} opts.width - Viewport width in px
 * @param {number} opts.height - Viewport height in px
 * @param {string[]} [opts.fonts] - Google Font family names to load
 * @returns {string} Complete HTML document string
 */
export function wrapInDocument(templateHtml, { width, height, fonts = [] }) {
  const fontLinks = fonts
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
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { width: ${width}px; height: ${height}px; overflow: hidden; }
    img { display: block; }
  </style>
</head>
<body>${templateHtml}</body>
</html>`;
}
