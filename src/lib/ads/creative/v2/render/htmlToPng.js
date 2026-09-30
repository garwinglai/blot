/**
 * A designed ad's HTML, rendered to a PNG, with a deterministic read of what broke.
 *
 * ⚠️ THE LAYOUT IS CHECKED IN THE DOM, NOT BY A VISION MODEL. The experiment's worst code
 * render was "11 min a day" running off the frame, and whether a line escapes its box is
 * a measurement: any element whose text is wider than its box or reaches past the canvas
 * edge is named, so the writer can be told exactly what to fix.
 */
import { getBrowser } from "./browser";

const PAGE_TIMEOUT_MS = 30000;

function findOverflow() {
  const W = document.documentElement.clientWidth;
  const H = document.documentElement.clientHeight;
  const out = [];
  for (const el of document.querySelectorAll("body *")) {
    const text = (el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) ? el.textContent.trim() : "";
    if (!text) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const clipped = el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== "visible";
    const offCanvas = r.right > W + 1 || r.bottom > H + 1 || r.left < -1 || r.top < -1;
    if (clipped || offCanvas) out.push(text.slice(0, 60));
  }
  return [...new Set(out)].slice(0, 6);
}

/** @returns {Promise<{ png: Buffer, overflow: string[] }>} */
export async function htmlToPng(html, { width, height }) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setViewport({ width, height });
    await page.setContent(html, { waitUntil: "networkidle0", timeout: PAGE_TIMEOUT_MS });
    await page.evaluate(() => document.fonts.ready);
    const overflow = await page.evaluate(findOverflow);
    const png = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width, height } });
    return { png: Buffer.from(png), overflow };
  } finally {
    await page.close().catch(() => {});
  }
}
