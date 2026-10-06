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
import { inventedOnCanvas, punctuationOnCanvas, postFrameOnCanvas, placeholderOnCanvas, priceUnitOnCanvas, quoteOnCanvas, addedWordsOnCanvas, missingWordsOnCanvas, brandRepeatedOnCanvas } from "./inventedOnCanvas";

const PAGE_TIMEOUT_MS = 30000;

// ⚠️ A CARD TUCKED BEHIND A CARD IS A STACK, NOT A FAULT (reference trial 2026-10-03). A fanned stack
// of cards (a reference ad's whole look) had its back cards' words read as "hidden under another
// element" and "set on top of each other", so the layout redrew a finished ad until its time ran out.
// Words whose own filled card is mostly covered by another card of about its size are the stack's.
// A headline with no card of its own, or a panel with a pill or a photo over its words, still counts.
function tuckedTexts() {
  const frame = document.body.getBoundingClientRect();
  const area = (b) => Math.max(0, b.width) * Math.max(0, b.height);
  const box = (e) => {
    if (e.tagName === "IMG" || /url\(/.test(getComputedStyle(e).backgroundImage)) return false;
    const c = (getComputedStyle(e).backgroundColor.match(/[\d.]+/g) || []).map(Number);
    const b = e.getBoundingClientRect();
    return c.length >= 3 && (c[3] === undefined || c[3] > 0.5) && area(b) <= 0.85 * area(frame);
  };
  const cardOf = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) if (box(e)) return e; return null; };
  const shared = (a, b) => area({ width: Math.min(a.right, b.right) - Math.max(a.left, b.left), height: Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) });
  const out = new Set();
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const text = node.textContent.trim();
    const card = node.parentElement && cardOf(node.parentElement);
    if (!text || !card) continue;
    const cb = card.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(node);
    const tucked = [...range.getClientRects()].some((r) => [0.1, 0.5, 0.9].some((f) => {
      const stack = document.elementsFromPoint(r.left + r.width * f, r.top + r.height / 2);
      const at = stack.indexOf(card);
      return at > 0 && stack.slice(0, at).some((e) => {
        if (card.contains(e) || e.contains(card) || !box(e)) return false;
        const eb = e.getBoundingClientRect();
        return area(eb) >= 0.5 * area(cb) && shared(eb, cb) >= 0.4 * area(cb);
      });
    }));
    if (tucked) out.add(text);
  }
  return [...out];
}

function findOverflow(tucked = []) {
  const back = new Set(tucked);
  // Test set 2026-10-01 drew "Try them, $98" and "Book a free 15-min call" as buttons too, and
  // round 9 "Tap to find your size".
  const CTA = /^(tap to\b|shop|buy|order|learn more|sign up|get started|start (your )?free|try\b|book\b|claim\b|schedule\b|request\b|reserve\b|review my\b|see my\b|get (a|your|my)\b|add to (cart|bag)|download|subscribe|get offer)\b/i;
  const W = document.documentElement.clientWidth;
  const H = document.documentElement.clientHeight;
  const out = [];
  // ⚠️ THE TEXT, NOT ITS BOX. Live 2026-09-30 "$59/mo" ran off the right edge from a heading whose
  // box sat inside the frame, so every text run is measured where it actually paints.
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent.trim();
    if (back.has(text)) continue;
    if (!text) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const offCanvas = [...range.getClientRects()].some((r) => r.width && (r.right > W + 1 || r.bottom > H + 1 || r.left < -1 || r.top < -1));
    const el = node.parentElement;
    // ⚠️ ANY CLIPPING BOX, NOT ONLY ITS OWN. Test set 2026-10-01: "Same work. One flat price." was
    // cut at "One fla" by a column two levels up, and the text's own box never overflowed.
    const rects = [...range.getClientRects()].filter((r) => r.width > 2);
    const clipper = (e) => { for (let a = e; a && a !== document.body; a = a.parentElement) { const cs = getComputedStyle(a); if (cs.overflowX !== "visible" || cs.overflowY !== "visible") { const b = a.getBoundingClientRect(); if (rects.some((r) => r.right > b.right + 2 || r.left < b.left - 2 || r.bottom > b.bottom + 2 || r.top < b.top - 2)) return true; } } return false; };
    const clipped = el && ((el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== "visible") || clipper(el));
    if (offCanvas || clipped) out.push(`"${text.slice(0, 60)}" runs outside its box or off the canvas`);
    // ⚠️ A LABEL LARGER THAN ITS PILL (round 10, 2026-10-01: "Approve" spilled out of its button).
    // Overflow left visible is not clipped, so the check above passed it. The nearest filled box is
    // the one the words were set in.
    const fill = (e) => { const c = (getComputedStyle(e).backgroundColor.match(/[\d.]+/g) || []).map(Number); return c.length >= 3 && (c[3] === undefined || c[3] > 0.5); };
    let box = el;
    for (let k = 0; box && k < 3 && !fill(box); k += 1) box = box.parentElement;
    if (!offCanvas && !clipped && box && box !== document.body && fill(box)) {
      const b = box.getBoundingClientRect();
      if (b.width * b.height < 0.25 * W * H && rects.some((r) => r.right > b.right + 2 || r.left < b.left - 2)) out.push(`"${text.slice(0, 40)}" spills out of the box it is set in; make the box fit the words`);
    }
    // ⚠️ WORDS ON THE LOGO (round 10: an app header set "Blot" across the logo). A small image is a
    // logo, an icon or an avatar, and nothing is set on top of one.
    // A logo set as a CSS background counts too (dogfood 2026-10-02: an avatar's logo ran across "Blot").
    const backed = [...document.body.querySelectorAll("*")].filter((n) => getComputedStyle(n).backgroundImage.includes("url("));
    const small = [...document.images, ...backed].map((im) => im.getBoundingClientRect()).filter((b) => b.width > 8 && b.width * b.height < 0.025 * W * H); // logo or icon size, not a captioned tile
    const onImage = rects.some((r) => small.some((b) => {
      const w = Math.min(r.right, b.right) - Math.max(r.left, b.left); const h = Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top);
      // ⚠️ ANY REAL OVERLAP (test set 2026-10-02): a wordmark logo set beside "Blot" in type ran into
      // it by a fifth of the word, under the old 20% bar, for the third time.
      // ⚠️ AND MEASURED AGAINST THE SMALLER OF THE TWO (regenerate trial 2026-10-02): a logo pill over
      // "before" covered a word but a tiny share of the whole headline line, and passed.
      return w > 2 && h > 2 && w * h > 0.05 * Math.min(r.width * r.height, b.width * b.height);
    }));
    if (onImage) out.push(`"${text.slice(0, 40)}" is set on top of a logo or icon; give it its own space`);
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
    if (back.has(text)) continue;
    if (!text || !node.parentElement) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    // ⚠️ THE LETTERS, NOT THE LINE BOX. Test set 2026-10-01: a 400px "7" has a line box far taller
    // than its ink, so a caption set neatly beneath it read as "on top". The ink is estimated from the
    // font size around the line's middle: caps and x-height sit about 0.4em above it and 0.33em below.
    const fs = parseFloat(getComputedStyle(node.parentElement).fontSize) || 0;
    for (const r of range.getClientRects()) {
      if (r.width <= 2 || r.height <= 2) continue;
      const mid = r.top + r.height / 2;
      const top = Math.max(r.top, mid - 0.45 * fs); const bottom = Math.min(r.bottom, mid + 0.35 * fs);
      runs.push({ el: node.parentElement, text, r: { left: r.left, right: r.right, width: r.width, top, bottom, height: Math.max(1, bottom - top) } });
    }
  }
  // A share of the smaller box, not a few pixels: tight display leading lets neighbouring lines touch.
  const crosses = (a, b) => {
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return w > 0 && h > 0 && w * h >= 0.2 * Math.min(a.width * a.height, b.width * b.height);
  };
  for (let i = 0; i < runs.length; i += 1) {
    for (let j = i + 1; j < runs.length; j += 1) {
      const a = runs[i]; const b = runs[j];
      if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
      if (crosses(a.r, b.r)) out.push(`"${a.text.slice(0, 30)}" and "${b.text.slice(0, 30)}" are set on top of each other; give each its own space`);
    }
  }
  // ⚠️ WORDS RUN TOGETHER (angles round 2, 2026-10-05): a table set "Wednesday" against "Harbor" with no
  // gap, so it read "WednesdayHarbor". Not on top of each other, so the check above passed it. Letters
  // from two elements on one line, closer than a tenth of the type, are named.
  const together = new Set();
  for (let i = 0; i < runs.length; i += 1) {
    for (let j = 0; j < runs.length; j += 1) {
      const a = runs[i]; const b = runs[j];
      if (i === j || a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
      if (!/[\p{L}\p{N}]$/u.test(a.text) || !/^[\p{L}\p{N}]/u.test(b.text)) continue;
      const fs = Math.min(parseFloat(getComputedStyle(a.el).fontSize) || 0, parseFloat(getComputedStyle(b.el).fontSize) || 0);
      const gap = b.r.left - a.r.right;
      const sameLine = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) >= 0.5 * Math.min(a.r.height, b.r.height);
      const key = `${a.text}|${b.text}`;
      if (sameLine && gap > -0.05 * fs && gap < 0.1 * fs && !together.has(key)) {
        together.add(key);
        out.push(`"${a.text.slice(-30)}" runs straight into "${b.text.slice(0, 30)}" with no space, so they read as one word; space them apart`);
      }
    }
  }
  // ⚠️ A LABEL ON A MARK (carousel round 3, 2026-10-05): "2.5x" set across a chart's end dot. A small
  // drawn shape (a dot, a bar end, an icon) under the letters, not the box the words are set in.
  const marks = [...document.body.querySelectorAll("*")].filter((e) => {
    if (runs.some((t) => e === t.el || e.contains(t.el))) return false;
    const b = e.getBoundingClientRect();
    if (b.width < 4 || b.height < 4 || b.width * b.height > 0.01 * W * H) return false;
    if (["circle", "ellipse", "rect", "path", "polygon"].includes(e.tagName.toLowerCase())) return true;
    const c = (getComputedStyle(e).backgroundColor.match(/[\d.]+/g) || []).map(Number);
    return c.length >= 3 && (c[3] === undefined || c[3] > 0.5);
  }).map((e) => e.getBoundingClientRect());
  const onMark = new Set();
  for (const { text, r } of runs) {
    if (onMark.has(text)) continue;
    const hit = marks.some((b) => {
      const w = Math.min(r.right, b.right) - Math.max(r.left, b.left); const h = Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top);
      return w > 2 && h > 2 && w * h > 0.15 * b.width * b.height;
    });
    if (hit) { onMark.add(text); out.push(`"${text.slice(0, 30)}" is set across a small drawn mark (a dot, bar or icon); move the words clear of it`); }
  }
  // ⚠️ TEXT UNDER A BOX. Test set 2026-10-01: two filled pills were set over the "THE WOOL RUNNER"
  // label, so its letters were hidden by the pills' fill, not by their words, and the check above
  // passed it. What the browser paints above the middle of the letters is asked directly; a
  // frame-sized overlay (grain, a scrim) is looked through, not counted.
  const frame = document.body.getBoundingClientRect();
  // A photo set over the words hides them as surely as a fill: an <img> (round 7: a headline under
  // the photo) or a panel painted with background-image (round 9: the same, one level removed).
  const filled = (e) => {
    const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); const c = (cs.backgroundColor.match(/[\d.]+/g) || []).map(Number);
    return b.width * b.height <= 0.85 * frame.width * frame.height
      && (e.tagName === "IMG" || /url\(/.test(cs.backgroundImage) || (c.length >= 3 && (c[3] === undefined || c[3] > 0.5)));
  };
  // Five points along the letters' middle, so a line half tucked behind a phone is seen too
  // (test set 2026-10-01: a sign-off ran behind a depicted phone, its middle still showing).
  const covered = new Set();
  for (const { el, text, r } of runs) {
    if (covered.has(text)) continue;
    // Two heights, so a label whose top half sits under a pill is seen (round 8: "AUSTIN, SINCE 2012").
    const points = [0.1, 0.3, 0.5, 0.7, 0.9].flatMap((f) => [[f, 0.3], [f, 0.7]]);
    const hidden = points.filter(([f, v]) => {
      const stack = document.elementsFromPoint(r.left + r.width * f, r.top + r.height * v);
      const below = stack.findIndex((e) => e === el || el.contains(e));
      return below > 0 && stack.slice(0, below).some((e) => !e.contains(el) && filled(e));
    }).length;
    if (hidden < 3) continue;
    covered.add(text);
    out.push(`"${text.slice(0, 30)}" is hidden under another element; move one so the words are clear`);
  }
  // ⚠️ TEXT A PHONE CANNOT READ (test set 2026-10-01). The canvas shows about 400px wide on a phone,
  // so a 16px label lands near 6px, and grey-on-grey captions vanished. Both are measured: the size
  // directly, the contrast against the nearest solid ground (skipped over a photo or a gradient).
  const MIN_PX = 20;
  const lum = (c) => {
    const [r, g, b] = c.slice(0, 3).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const rgba = (s) => (s.match(/[\d.]+/g) || []).map(Number);
  const groundOf = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.backgroundImage && cs.backgroundImage !== "none") return null;
      const c = rgba(cs.backgroundColor);
      if (c.length >= 3 && (c[3] === undefined || c[3] > 0.9)) return c;
    }
    return null;
  };
  // Text over a photograph has no solid ground to measure, so it is left to the review.
  const imgRects = [...document.images].map((i) => i.getBoundingClientRect()).filter((r) => r.width > 40 && r.height > 40);
  const overImage = (el) => {
    const r = el.getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.top + r.height / 2;
    return imgRects.some((b) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom);
  };
  const small = []; const faint = [];
  const walk3 = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walk3.nextNode(); node; node = walk3.nextNode()) {
    const text = node.textContent.trim();
    if (back.has(text)) continue;
    const el = node.parentElement;
    if (!text || !el) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    // A lone mark (a check, a cross, a quote glyph, stars) is decoration, not words to read.
    if (!/[A-Za-z0-9]{2}/.test(text)) continue;
    const fs = parseFloat(cs.fontSize) || 0;
    if (fs && fs < MIN_PX) small.push(`"${text.slice(0, 24)}" (${Math.round(fs)}px)`);
    const ground = overImage(el) ? null : groundOf(el);
    const ink = rgba(cs.color);
    if (ground && ink.length >= 3 && (ink[3] === undefined || ink[3] > 0.5)) {
      const [hi, lo] = [lum(ink), lum(ground)].sort((a, b) => b - a);
      if ((hi + 0.05) / (lo + 0.05) < 3) faint.push(`"${text.slice(0, 24)}"`);
    }
  }
  if (small.length) out.push(`${small.slice(0, 3).join(", ")} ${small.length > 1 ? "are" : "is"} too small to read on a phone, where this ad shows about 400px wide; set every word at ${MIN_PX + 4}px or more, or leave it out`);
  if (faint.length) out.push(`${faint.slice(0, 3).join(", ")} ${faint.length > 1 ? "are" : "is"} too faint against ${faint.length > 1 ? "their" : "its"} ground to read; give text strong contrast`);
  // ⚠️ PICTURES DRAWN FROM SHAPES (dogfood 2026-10-02): "a board of 20 ads" came out as 20 colored
  // boxes holding a bar or a bottle outline, through the brief's own rule against blank tiles. Four
  // or more same-size boxes side by side with no words and no image in them are counted, not judged.
  const pictured = (el) => el.querySelector("img, picture, video, image")
    || [el, ...el.querySelectorAll("*")].some((n) => getComputedStyle(n).backgroundImage.includes("url("));
  const painted = (el) => el.children.length > 0 || getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)";
  const groups = new Map();
  for (const el of document.body.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    const area = r.width * r.height;
    if (area < 0.004 * W * H || area > 0.15 * W * H || el.textContent.trim() || !painted(el) || pictured(el)) continue;
    const key = `${Math.round(r.width / 12)}x${Math.round(r.height / 12)}`;
    const siblings = groups.get(el.parentElement) || new Map();
    siblings.set(key, (siblings.get(key) || 0) + 1);
    groups.set(el.parentElement, siblings);
  }
  const tiles = Math.max(0, ...[...groups.values()].flatMap((s) => [...s.values()]));
  if (tiles >= 4) out.push(`${tiles} boxes drawn from shapes stand in for pictures; a set of shots or ads comes only from the photograph, so show the photograph that holds them, large, cropped to a side with object-position where needed, and draw no tiles for it`);
  // ⚠️ ONE LINE TWICE (dogfood 2026-10-02): "AI that runs your Meta ads" set as the headline and
  // again over the photo, and "This morning" as a pill and again as the card's title. A run of two
  // words or more painted twice is a part repeating another; a lone "Approve" per row is not.
  const said = new Map();
  const runs2 = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = runs2.nextNode(); n; n = runs2.nextNode()) {
    // Punctuation is not a different line (live carousel 2026-10-05: "Spend too little" as a pill and "Spend too little." under it).
    const t = n.textContent.trim().toLowerCase().replace(/[.,!?;:"'\u2018\u2019\u201c\u201d\u2026]+/g, "").replace(/\s+/g, " ").trim();
    if (t.split(" ").length >= 2) said.set(t, (said.get(t) || 0) + 1);
  }
  for (const [t, n] of said) if (n > 1) out.push(`"${t.slice(0, 40)}" is set ${n} times; say it once`);
  // An image that did not load is a hole in the ad (a made-up src, a dead link).
  for (const img of document.querySelectorAll("img")) {
    if (!img.complete || img.naturalWidth === 0) out.push(`an image failed to load (${(img.getAttribute("src") || "").slice(0, 40) || "no src"})`);
  }
  return [...new Set(out)].slice(0, 6);
}

/**
 * Display type that runs past the frame is scaled down until it fits. Runs in the page, before the checks.
 *
 * ⚠️ FITTING TYPE IS LAYOUT MATH, SO CODE DOES IT (deterministic over AI). Test set rounds 7 and 8
 * (2026-10-01): a full-width "$1,800" ran off the right edge through every redraw, because the writer
 * guesses a font size it cannot measure. Only type of 48px and up is touched, the size a headline or
 * a big number is set at; smaller text that escapes is a layout fault and goes back to the writer.
 * The block holding it is zoomed, so a "$" set in its own span shrinks with the number.
 */
function fitToFrame() {
  const W = document.documentElement.clientWidth;
  for (let pass = 0; pass < 3; pass += 1) {
    let changed = false;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const done = new Set();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!node.textContent.trim() || !el || parseFloat(getComputedStyle(el).fontSize) < 48) continue;
      let block = el;
      while (block.parentElement && block !== document.body && getComputedStyle(block).display === "inline") block = block.parentElement;
      if (done.has(block) || block === document.body) continue;
      const range = document.createRange();
      range.selectNodeContents(block);
      const rects = [...range.getClientRects()].filter((r) => r.width > 2);
      if (!rects.length) continue;
      const left = Math.min(...rects.map((r) => r.left)); const right = Math.max(...rects.map((r) => r.right));
      if (right <= W + 1 && left >= -1) continue;
      const margin = Math.max(24, Math.min(Math.max(left, 0), 80));
      const scale = Math.max(0.6, (W - 2 * margin) / (right - left));
      block.style.zoom = String((parseFloat(getComputedStyle(block).zoom) || 1) * scale);
      done.add(block);
      changed = true;
    }
    if (!changed) break;
  }
}

/** Where the logo landed, so its contrast can be measured in the pixels. */
// ⚠️ THE OWNER'S SCREENSHOT IS SHOWN WHOLE (reference trial 2026-10-03): a layout set it in a tablet
// with its left edge cut off by the screen. Measured: cropped by an ancestor that clips, by the frame,
// or by object-fit cover in a box of another shape.
function screenCut(url) {
  const img = [...document.images].find((i) => url && (i.getAttribute("src") === url || i.src === url));
  if (!img || !img.naturalWidth) return [];
  const r = img.getBoundingClientRect();
  const slack = 0.02 * Math.max(r.width, r.height);
  const frame = document.body.getBoundingClientRect();
  const clips = [frame];
  for (let e = img.parentElement; e && e !== document.documentElement; e = e.parentElement) {
    const cs = getComputedStyle(e);
    if (cs.overflow !== "visible" || cs.overflowX !== "visible" || cs.overflowY !== "visible") clips.push(e.getBoundingClientRect());
  }
  const cut = clips.some((c) => r.left < c.left - slack || r.right > c.right + slack || r.top < c.top - slack || r.bottom > c.bottom + slack);
  const fit = getComputedStyle(img).objectFit;
  const ratio = (r.width / r.height) / (img.naturalWidth / img.naturalHeight);
  const cropped = fit === "cover" && Math.abs(ratio - 1) > 0.03;
  if (cut || cropped) return [`the owner's screenshot is cut off; show all of it inside the device, in a screen of exactly its shape (aspect-ratio: ${img.naturalWidth} / ${img.naturalHeight}, object-fit: contain), with nothing past the screen's edges`];
  // Whole but in a box of another shape: it sits between empty bands (trial 2026-10-03 again).
  return fit === "contain" && Math.abs(ratio - 1) > 0.05
    ? [`the owner's screenshot sits between empty bands inside the device; make the device's screen exactly its shape (aspect-ratio: ${img.naturalWidth} / ${img.naturalHeight}) so it fills the screen`]
    : [];
}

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
export async function htmlToPng(html, { width, height, logoUrl = null, allowed = null, quotes = null, idea = null, words = null, brandName = null, screenUrl = null }) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setViewport({ width, height });
    await page.setContent(html, { waitUntil: "networkidle0", timeout: PAGE_TIMEOUT_MS });
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(fitToFrame);
    const tucked = await page.evaluate(tuckedTexts);
    const overflow = await page.evaluate(findOverflow, tucked);
    const logoRect = await page.evaluate(logoBox, logoUrl);
    const screen = screenUrl ? await page.evaluate(screenCut, screenUrl) : [];
    const shown = await page.evaluate(() => document.body.innerText || "");
    // A tucked card's words are the stack's look, not lines the layout added to be read.
    const front = tucked.reduce((t, words) => t.split(words).join(" "), shown);
    const png = Buffer.from(await page.screenshot({ type: "png", clip: { x: 0, y: 0, width, height } }));
    return { png, overflow: [...overflow, ...screen, ...inventedOnCanvas(shown, allowed), ...punctuationOnCanvas(shown), ...postFrameOnCanvas(shown), ...placeholderOnCanvas(shown, allowed), ...priceUnitOnCanvas(shown, allowed), ...quoteOnCanvas(shown, quotes), ...addedWordsOnCanvas(front, idea), ...missingWordsOnCanvas(shown, words), ...brandRepeatedOnCanvas(shown, brandName), ...(await inspectRender(png, { width, height, logoRect }))] };
  } finally {
    await page.close().catch(() => {});
  }
}
