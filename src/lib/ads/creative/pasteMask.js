/**
 * pasteMask — which pixels of a brushed edit get pasted back onto the original,
 * and how they're blended in.
 *
 * The image model redraws the WHOLE picture even when told to change one spot:
 * text edges shift, textures re-grain, and the file comes back smaller. So the
 * brush can't be a promise on its own. This is the promise: after the model
 * runs, only the area that belongs to the edit is taken from the result, and
 * every other pixel is the original's.
 *
 * "Belongs to the edit" = the user's mark, plus any real change that TOUCHES
 * the mark. The mark alone isn't enough: someone paints over the word "Deny"
 * and the model rightly removes the whole button, or they dab a spot and say
 * "add text here" and the text needs more room than the dab. A change that
 * doesn't touch the mark (the redrawn headline across the frame) is dropped.
 *
 * The paste itself is a seamless clone (Poisson blending, what OpenCV's
 * seamlessClone and Photoshop's healing brush do): inside the region we keep the
 * result's SHAPES, but its colours are pinned to the original along the region's
 * edge. That matters because the model also drifts colour. It recoloured a whole
 * header band while removing one label, and a plain paste carried the wrong band
 * colour in. Pinned to the edge, the band stays the original colour, a removed
 * button fills with the card around it, and there is no seam.
 *
 * What counts as a change is measured AFTER subtracting the model's local colour
 * drift (driftField), so a band it recoloured doesn't connect the mark to the
 * headline above it. A zone around the mark decides which changes count; a
 * change that counts comes through whole, so a word is never cut in half.
 *
 * Pure math on raw pixel buffers, no image library, so it's testable. All sizes
 * scale with the picture so a 540px and a 2160px image behave the same.
 *
 * Buffers are interleaved, `channels` per pixel (3 or 4); `mark` is one byte per
 * pixel, nonzero inside the brush stroke.
 */

// A real change, not redraw noise. The redraw on an untouched area averaged
// 6/255; resampling a sharp edge spikes higher but only along lines a few px
// thick, which the opening below removes. Low enough to see a light-grey button
// turn white (a change of 18), which a higher cut missed.
const CHANGE_THRESHOLD = 14;

/**
 * The model's broad colour drift at every pixel: the median, over a window about
 * 16% of the frame across, of how far each channel moved. Medians of block
 * averages on a coarse grid, then bilinear back up, so it's cheap. A small
 * change (a removed label, new letters, a recoloured button) is a minority of
 * its window and drops out of the median; a band the model recoloured is the
 * majority and IS the median. Returns Float32Array(width·height·3).
 */
export function driftField(orig, result, width, height, channels) {
  const R = Math.max(4, Math.round(Math.min(width, height) * 0.08));
  const b = Math.max(2, Math.round(R / 4));
  const gw = Math.ceil(width / b);
  const gh = Math.ceil(height / b);
  const cell = new Float32Array(gw * gh * 3);
  const cnt = new Float32Array(gw * gh);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const g = Math.floor(y / b) * gw + Math.floor(x / b);
      const i = (y * width + x) * channels;
      for (let c = 0; c < 3; c++) cell[g * 3 + c] += orig[i + c] - result[i + c];
      cnt[g]++;
    }
  }
  for (let g = 0; g < cnt.length; g++) for (let c = 0; c < 3; c++) cell[g * 3 + c] /= cnt[g] || 1;

  const k = Math.ceil(R / b);
  const med = new Float32Array(gw * gh * 3);
  const vals = [];
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      for (let c = 0; c < 3; c++) {
        vals.length = 0;
        for (let yy = Math.max(0, gy - k); yy <= Math.min(gh - 1, gy + k); yy++) {
          for (let xx = Math.max(0, gx - k); xx <= Math.min(gw - 1, gx + k); xx++) vals.push(cell[(yy * gw + xx) * 3 + c]);
        }
        vals.sort((p, q) => p - q);
        med[(gy * gw + gx) * 3 + c] = vals[vals.length >> 1];
      }
    }
  }

  const out = new Float32Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    const fy = Math.min(gh - 1, Math.max(0, (y + 0.5) / b - 0.5));
    const y0 = Math.floor(fy), y1 = Math.min(gh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(gw - 1, Math.max(0, (x + 0.5) / b - 0.5));
      const x0 = Math.floor(fx), x1 = Math.min(gw - 1, x0 + 1), tx = fx - x0;
      for (let c = 0; c < 3; c++) {
        const v00 = med[(y0 * gw + x0) * 3 + c], v01 = med[(y0 * gw + x1) * 3 + c];
        const v10 = med[(y1 * gw + x0) * 3 + c], v11 = med[(y1 * gw + x1) * 3 + c];
        out[(y * width + x) * 3 + c] = (v00 * (1 - tx) + v01 * tx) * (1 - ty) + (v10 * (1 - tx) + v11 * tx) * ty;
      }
    }
  }
  return out;
}

/**
 * 1 where a colour channel moved by more than the threshold BEYOND the model's
 * local drift: a real edit, not the model recolouring the neighbourhood.
 */
export function changeMap(orig, result, width, height, channels) {
  const drift = driftField(orig, result, width, height, channels);
  const out = new Uint8Array(width * height);
  for (let p = 0, i = 0; p < out.length; p++, i += channels) {
    let d = 0;
    for (let c = 0; c < 3; c++) {
      const v = Math.abs(orig[i + c] - result[i + c] - drift[p * 3 + c]);
      if (v > d) d = v;
    }
    out[p] = d > CHANGE_THRESHOLD ? 1 : 0;
  }
  return out;
}

// Square min/max filter, separable, sliding window. `take` is Math.min for an
// erode and Math.max for a dilate; works on 0/1 masks and 0..255 alpha alike.
function squareFilter(src, width, height, r, take) {
  if (r <= 0) return src.slice();
  const tmp = new Uint8Array(src.length);
  const out = new Uint8Array(src.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let v = src[row + x];
      for (let k = Math.max(0, x - r); k <= Math.min(width - 1, x + r); k++) v = take(v, src[row + k]);
      tmp[row + x] = v;
    }
  }
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      let v = tmp[y * width + x];
      for (let k = Math.max(0, y - r); k <= Math.min(height - 1, y + r); k++) v = take(v, tmp[k * width + x]);
      out[y * width + x] = v;
    }
  }
  return out;
}
export const erode = (m, w, h, r) => squareFilter(m, w, h, r, Math.min);
export const dilate = (m, w, h, r) => squareFilter(m, w, h, r, Math.max);

/**
 * The seed plus every changed pixel connected to it (4-connected). Travels only
 * through seed or changed pixels, so an untouched gap stops it.
 */
export function growFrom(seed, change, width, height) {
  const out = new Uint8Array(seed.length);
  const stack = new Int32Array(seed.length);
  let top = 0;
  for (let p = 0; p < seed.length; p++) if (seed[p]) { out[p] = 1; stack[top++] = p; }
  while (top > 0) {
    const p = stack[--top];
    const x = p % width;
    const near = [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p - width, p + width];
    for (const q of near) {
      if (q < 0 || q >= seed.length || out[q] || !change[q]) continue;
      out[q] = 1;
      stack[top++] = q;
    }
  }
  return out;
}

/**
 * The changed pixels nearest the seed (breadth-first outward, within `inZone`),
 * plus any no more than `slack` px further. 1 per pixel; empty if none.
 */
export function nearestChanges(seed, change, width, height, inZone, slack) {
  const total = seed.length;
  const dist = new Int32Array(total).fill(-1);
  const queue = new Int32Array(total);
  let head = 0, tail = 0;
  for (let p = 0; p < total; p++) if (seed[p]) { dist[p] = 0; queue[tail++] = p; }
  const out = new Uint8Array(total);
  let found = -1;
  while (head < tail) {
    const p = queue[head++];
    if (found >= 0 && dist[p] > found + slack) break;
    if (change[p] && !seed[p] && inZone(p)) {
      if (found < 0) found = dist[p];
      out[p] = 1;
    }
    const x = p % width;
    const near = [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p >= width ? p - width : -1, p + width < total ? p + width : -1];
    for (const q of near) {
      if (q < 0 || dist[q] >= 0 || !inZone(q)) continue;
      dist[q] = dist[p] + 1;
      queue[tail++] = q;
    }
  }
  return out;
}

/**
 * Fill any hole the region encloses. A hole is a pocket of pixels the clone
 * would treat as edge, and if it holds a bit of what was removed (a sliver of
 * the old button), its colour bleeds out as a soft blob.
 */
export function fillHoles(region, width, height) {
  const out = Uint8Array.from(region);
  const seen = new Uint8Array(region.length);
  const stack = new Int32Array(region.length);
  let top = 0;
  const push = (p) => { if (!out[p] && !seen[p]) { seen[p] = 1; stack[top++] = p; } };
  for (let x = 0; x < width; x++) { push(x); push((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { push(y * width); push(y * width + width - 1); }
  while (top > 0) {
    const p = stack[--top];
    const x = p % width;
    if (x > 0) push(p - 1);
    if (x < width - 1) push(p + 1);
    if (p >= width) push(p - width);
    if (p + width < region.length) push(p + width);
  }
  for (let p = 0; p < out.length; p++) if (!out[p] && !seen[p]) out[p] = 1;
  return out;
}

/**
 * The region to paste: 1 per pixel inside. The mark, plus every real change
 * that touches it, or, when none does, the real changes in the zone around it
 * (its box grown by its own longer side each way, at least 30% of the frame).
 * Returns { region, coverage }.
 */
export function buildPasteRegion({ orig, result, mark, width, height, channels }) {
  const s = Math.min(width, height);
  const px = (share, min = 1) => Math.max(min, Math.round(s * share));

  // Real changes as solid areas: an opening (erode, then dilate) deletes the
  // thin lines a redraw leaves along text and edges while keeping the blobs an
  // actual edit makes (a removed button, new letters).
  const r = px(0.002);
  const opened = dilate(erode(changeMap(orig, result, width, height, channels), width, height, r), width, height, r);

  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  const binaryMark = new Uint8Array(mark.length);
  for (let p = 0; p < mark.length; p++) {
    if (!mark[p]) continue;
    binaryMark[p] = 1;
    const x = p % width;
    const y = (p - x) / width;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return { region: binaryMark, coverage: 0 };
  const grow = Math.max(Math.max(x1 - x0, y1 - y0), px(0.3));
  const zone = [x0 - grow, y0 - grow, x1 + grow, y1 + grow];
  const inZone = (p) => {
    const x = p % width;
    const y = (p - x) / width;
    return x >= zone[0] && x <= zone[2] && y >= zone[1] && y <= zone[3];
  };

  // Seed: the mark, padded so a change starting just past the stroke counts.
  const seed = dilate(binaryMark, width, height, px(0.01));
  // Bridge the gaps between letters and words, so new text is one piece
  // instead of stopping at the letter under the dab.
  const bridged = erode(dilate(opened, width, height, px(0.015)), width, height, px(0.015));
  let grown = growFrom(seed, bridged, width, height);
  // The model sometimes puts the edit NEAR the mark, not on it (new text just
  // below the dab). Nothing touching the mark would then mean "nothing
  // happened", so take the change NEAREST the mark (and any about as near).
  // Not everything in the zone: the model also re-renders words it was told
  // to leave alone, a shifted word reads as a real change, and the nearest one
  // is the edit while the redrawn headline further off is not.
  let touched = false;
  for (let p = 0; p < grown.length && !touched; p++) if (grown[p] && bridged[p] && !seed[p]) touched = true;
  if (!touched) {
    const near = nearestChanges(seed, bridged, width, height, inZone, px(0.02));
    for (let p = 0; p < near.length; p++) if (seed[p]) near[p] = 1;
    grown = growFrom(near, bridged, width, height);
  }
  // A piece of the edit comes through whole, even past the zone: cutting
  // through a word leaves "Free for 7 day". Only a runaway (over a third of the
  // frame, which an edit near one mark isn't) is trimmed back to the zone.
  let area = 0;
  for (let p = 0; p < grown.length; p++) area += grown[p];
  if (area > grown.length * 0.35) for (let p = 0; p < grown.length; p++) if (!inZone(p)) grown[p] = 0;

  // Close narrow notches (dilate past them, erode back) and fill holes, so the
  // pinned edge never runs through a sliver of what was removed.
  const closed = erode(dilate(grown, width, height, px(0.03)), width, height, px(0.02));
  const region = fillHoles(closed, width, height);
  let n = 0;
  for (let p = 0; p < region.length; p++) n += region[p];
  return { region, coverage: n / region.length };
}

/**
 * Seamless clone of `result` into `orig` over `region`, all channels. Solves
 * for a smooth correction h with h = orig − result on the region's edge and
 * Δh = 0 inside (successive over-relaxation), then writes result + h inside the
 * region and the original's bytes everywhere else.
 */
export function seamlessPaste(orig, result, region, width, height, channels) {
  const out = Uint8Array.from(orig);
  const total = region.length;
  const pos = new Int32Array(total).fill(-1);
  let N = 0;
  for (let p = 0; p < total; p++) if (region[p]) pos[p] = N++;
  if (!N) return out;
  const idx = new Int32Array(N);
  for (let p = 0; p < total; p++) if (pos[p] >= 0) idx[pos[p]] = p;

  // Neighbours worked out once: inside ones as region indices (CSR), edge ones
  // as pixel offsets whose fixed difference is summed per channel below.
  const inStart = new Int32Array(N + 1);
  const inList = new Int32Array(4 * N);
  const edgeStart = new Int32Array(N + 1);
  const edgeList = new Int32Array(4 * N);
  const K = new Float32Array(N);
  let ni = 0, ne = 0;
  for (let i = 0; i < N; i++) {
    inStart[i] = ni;
    edgeStart[i] = ne;
    const p = idx[i];
    const x = p % width;
    const cands = [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p >= width ? p - width : -1, p + width < total ? p + width : -1];
    for (const q of cands) {
      if (q < 0) continue;
      K[i]++;
      if (pos[q] >= 0) inList[ni++] = pos[q];
      else edgeList[ne++] = q;
    }
  }
  inStart[N] = ni;
  edgeStart[N] = ne;

  // A uniform drift is solved by the starting guess below, so the passes only
  // smooth out uneven drift; past ~350 they stop changing anything visible.
  const iters = Math.max(100, Math.min(350, Math.round(2 * Math.sqrt(N))));
  const OMEGA = 1.9;
  const h = new Float32Array(N);
  const E = new Float32Array(N);

  for (let c = 0; c < channels; c++) {
    // An opaque picture's alpha needs no solve: keep the original's.
    if (c === 3 && orig.every((v, j) => j % channels !== 3 || v === 255)) continue;
    // Fixed edge sum per pixel: the difference the original wants there.
    let sum = 0, cnt = 0;
    for (let i = 0; i < N; i++) {
      let e = 0;
      for (let k = edgeStart[i]; k < edgeStart[i + 1]; k++) {
        const q = edgeList[k] * channels + c;
        e += orig[q] - result[q];
      }
      E[i] = e;
      sum += e;
      cnt += edgeStart[i + 1] - edgeStart[i];
    }
    // Start at the average edge difference: a uniform colour drift (the common
    // case) is solved before the first iteration.
    h.fill(cnt ? sum / cnt : 0);
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < N; i++) {
        let acc = E[i];
        for (let k = inStart[i]; k < inStart[i + 1]; k++) acc += h[inList[k]];
        h[i] += OMEGA * (acc / K[i] - h[i]);
      }
    }
    for (let i = 0; i < N; i++) {
      const o = idx[i] * channels + c;
      const v = result[o] + h[i];
      out[o] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
    }
  }
  return out;
}
