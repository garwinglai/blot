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
import { inspectRender } from "./inspectRender";
import { inventedOnCanvas, punctuationOnCanvas } from "./inventedOnCanvas";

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
    // A button is a filled pill: a table cell or a highlighted word that happens to read "Start free" is not.
    const rounded = (e) => e && parseFloat(getComputedStyle(e).borderTopLeftRadius) > 0;
    if (CTA.test(text) && el && getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)" && (rounded(el) || rounded(el.parentElement))) out.push(`a drawn "${text.slice(0, 30)}" button, which Meta does not allow because it adds the real button under the ad`);
  }
  // ⚠️ TEXT ON TEXT. Smoke render 2026-09-30: the "Allbirds" sign-off set on top of "One shoe.",
  // inside the frame and unclipped, so nothing above caught it. Runs of different elements whose
  // painted boxes cross by a real share of the smaller one are named.
  const runs = [];
  const walk2 = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walk2.nextNode(); node; node = walk2.nextNode()) {
    const text = node.textContent.trim();
    if (!text || !node.parentElement) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) if (r.width > 2 && r.height > 2) runs.push({ el: node.parentElement, text, r });
  }
  // A share of the smaller box, not a few pixels: tight display leading lets neighbouring lines touch.
  const crosses = (a, b) => {
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return w > 0 && h > 0 && w * h >= 0.3 * Math.min(a.width * a.height, b.width * b.height);
  };
  for (let i = 0; i < runs.length; i += 1) {
    for (let j = i + 1; j < runs.length; j += 1) {
      const a = runs[i]; const b = runs[j];
      if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
      if (crosses(a.r, b.r)) out.push(`"${a.text.slice(0, 30)}" and "${b.text.slice(0, 30)}" are set on top of each other; give each its own space`);
    }
  }
  // An image that did not load is a hole in the ad (a made-up src, a dead link).
  for (const img of document.querySelectorAll("img")) {
    if (!img.complete || img.naturalWidth === 0) out.push(`an image failed to load (${(img.getAttribute("src") || "").slice(0, 40) || "no src"})`);
  }
  return [...new Set(out)].slice(0, 6);
}

/** Where the logo landed, so its contrast can be measured in the pixels. */
function logoBox(url) {
  const img = [...document.images].find((i) => url && (i.getAttribute("src") === url || i.src === url));
  if (!img) return null;
  const r = img.getBoundingClientRect();
  return r.width && r.height ? { x: r.x, y: r.y, width: r.width, height: r.height } : null;
}

/**
 * @param {string[]|null} [opts.allowed] the ad's own checked words; a figure on the canvas outside them was
 *   added by the layout writer (see inventedOnCanvas). Null skips the check.
 * @returns {Promise<{ png: Buffer, overflow: string[] }>}
 */
export async function htmlToPng(html, { width, height, logoUrl = null, allowed = null }) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setViewport({ width, height });
    await page.setContent(html, { waitUntil: "networkidle0", timeout: PAGE_TIMEOUT_MS });
    await page.evaluate(() => document.fonts.ready);
    const overflow = await page.evaluate(findOverflow);
    const logoRect = await page.evaluate(logoBox, logoUrl);
    const shown = await page.evaluate(() => document.body.innerText || "");
    const png = Buffer.from(await page.screenshot({ type: "png", clip: { x: 0, y: 0, width, height } }));
    return { png, overflow: [...overflow, ...inventedOnCanvas(shown, allowed), ...punctuationOnCanvas(shown), ...(await inspectRender(png, { width, height, logoRect }))] };
  } finally {
    await page.close().catch(() => {});
  }
}
