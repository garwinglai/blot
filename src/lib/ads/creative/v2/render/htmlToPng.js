/**
 * A designed ad's HTML, rendered to a PNG, with a deterministic read of what broke.
 *
 * ⚠️ THE LAYOUT IS CHECKED IN THE DOM, NOT BY A VISION MODEL. The experiment's worst code
 * render was "11 min a day" running off the frame, and whether a line escapes its box is
 * a measurement: any element whose text is wider than its box or reaches past the canvas
 * edge is named, so the writer can be told exactly what to fix. So is an image that did not
 * load: live 2026-09-30 three designed ads shipped a made-up product src as a broken icon.
 */
import { getBrowser } from "./browser";

const PAGE_TIMEOUT_MS = 30000;

function findOverflow() {
  const CTA = /^(shop|buy|order|learn more|sign up|get started|start (your )?free|try (it )?(for )?free|book (now|a call)|download|subscribe|get offer)\b/i;
  const W = document.documentElement.clientWidth;
  const H = document.documentElement.clientHeight;
  const out = [];
  // ⚠️ THE TEXT, NOT ITS BOX. Live 2026-09-30 "$59/mo" ran off the right edge from a heading whose
  // box sat inside the frame, so every text run is measured where it actually paints.
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent.trim();
    if (!text) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const offCanvas = [...range.getClientRects()].some((r) => r.width && (r.right > W + 1 || r.bottom > H + 1 || r.left < -1 || r.top < -1));
    const el = node.parentElement;
    const clipped = el && el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== "visible";
    if (offCanvas || clipped) out.push(`"${text.slice(0, 60)}" runs outside its box or off the canvas`);
    // Meta draws the real button under the ad and forbids a drawn one; a depicted screen's own
    // controls (Approve, Edit) are the product and stay. Live 2026-09-30: "Shop now" in a price band.
    if (CTA.test(text) && el && getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)") out.push(`a drawn "${text.slice(0, 30)}" button, which Meta does not allow because it adds the real button under the ad`);
  }
  // An image that did not load is a hole in the ad (a made-up src, a dead link).
  for (const img of document.querySelectorAll("img")) {
    if (!img.complete || img.naturalWidth === 0) out.push(`an image failed to load (${(img.getAttribute("src") || "").slice(0, 40) || "no src"})`);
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
