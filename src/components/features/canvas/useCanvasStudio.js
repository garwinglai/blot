"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { parseReshapeIntent } from "./reshapeIntent";
import { nearestModelAspect } from "@/lib/ads/creative/reframe";

const UNDO_CAP = 50; // session fine-tune tool — bound the undo stack's memory

function loadMeta(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({ width: 1024, height: 1024 });
    img.src = url;
  });
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.suggestion || data.error || "Request failed");
  return data;
}

/**
 * State for the Canvas studio. The whole surface is one structure:
 * `{ images, activeId }` — a list of images (imports + AI / reshape results) where
 * EACH image owns its own editable overlays (`layers`) and non-destructive `crop`.
 * The active image is the one being edited. Because layers live on the image,
 * switching images keeps each one's edits, and persisting is naturally per-image.
 * Every change funnels through commit(), which drives one undo/redo stack.
 * Overlays flatten to pixels only when the component sends an AI edit or exports.
 * In-memory until autosave persists it; "Save to Assets" stays a separate action.
 */
export default function useCanvasStudio({ brandStyle = null } = {}) {
  const [state, setState] = useState({ images: [], activeId: null });
  // Held in a ref, not a dep: the brand kit arrives asynchronously and addText
  // must not get a new identity (and re-render every toolbar) when it lands.
  const brandStyleRef = useRef(brandStyle);
  brandStyleRef.current = brandStyle;
  const [past, setPast] = useState([]); // undo snapshots of state
  const [future, setFuture] = useState([]); // redo snapshots
  const [busy, setBusy] = useState(null); // null | "editing"
  const [error, setError] = useState(null);
  const [mode, setMode] = useState("view"); // "view" | "crop" (transient, not undone)
  const [cropRect, setCropRect] = useState(null); // { x, y, width, height } in image px
  const [selectedLayerId, setSelectedLayerId] = useState(null);

  const stateRef = useRef(state); // synchronous mirror for commit/undo
  const busyRef = useRef(null);
  const coalesceRef = useRef(null); // merges a continuous gesture into one undo step
  const idRef = useRef(0);
  const nextId = () => `c${(idRef.current += 1)}`;
  useEffect(() => { busyRef.current = busy; }, [busy]);

  const active = state.images.find((i) => i.id === state.activeId) || null;
  const image = active; // base meta (url/width/height/label/source/model/base)
  const layers = active?.layers ?? [];
  const crop = active?.crop ?? null;
  const history = state.images;

  // Transient UI reset (NOT part of state / undo): exit crop + drop selection.
  const clearTransient = useCallback(() => {
    setMode("view");
    setCropRect(null);
    setSelectedLayerId(null);
  }, []);

  // The single funnel for every state change. Pushes the pre-change state onto the
  // undo stack and clears redo — unless `coalesce` matches the previous change, in
  // which case it folds into that step (a drag or typing burst = one undo).
  const commit = useCallback((next, { coalesce = null } = {}) => {
    const cur = stateRef.current;
    const nextState = typeof next === "function" ? next(cur) : next;
    if (!nextState || nextState === cur) return;
    const merge = coalesce && coalesceRef.current === coalesce;
    stateRef.current = nextState;
    setState(nextState);
    if (!merge) {
      if (cur.images.length) setPast((p) => (p.length >= UNDO_CAP ? [...p.slice(p.length - UNDO_CAP + 1), cur] : [...p, cur]));
      setFuture((f) => (f.length ? [] : f));
    }
    coalesceRef.current = coalesce;
  }, []);

  // Update just the active image (the common case for layer/crop edits).
  const commitActive = useCallback((updater, opts) => {
    commit((st) => {
      if (!st.activeId) return st;
      return { ...st, images: st.images.map((im) => (im.id === st.activeId ? updater(im) : im)) };
    }, opts);
  }, [commit]);

  const undo = useCallback(() => {
    if (busyRef.current || past.length === 0) return;
    const prev = past[past.length - 1];
    const cur = stateRef.current;
    stateRef.current = prev;
    setState(prev);
    setPast(past.slice(0, -1));
    setFuture((f) => [cur, ...f]);
    coalesceRef.current = null;
    clearTransient();
  }, [past, clearTransient]);

  const redo = useCallback(() => {
    if (busyRef.current || future.length === 0) return;
    const next = future[0];
    const cur = stateRef.current;
    stateRef.current = next;
    setState(next);
    setFuture(future.slice(1));
    setPast((p) => [...p, cur]);
    coalesceRef.current = null;
    clearTransient();
  }, [future, clearTransient]);

  const canUndo = past.length > 0;
  const canRedo = future.length > 0;

  // ── Images (the version strip; each carries its own layers + crop) ─────────
  const addImage = useCallback(async (url, label = "Image") => {
    setError(null);
    const meta = await loadMeta(url);
    const entry = { id: nextId(), url, ...meta, label, source: "imported", layers: [], crop: null };
    clearTransient();
    commit((st) => ({ images: [...st.images, entry], activeId: entry.id }));
  }, [commit, clearTransient]);

  // Seed the base image WITHOUT waiting on the session fetch, so the image
  // starts downloading the moment the studio mounts instead of after the
  // round-trip to /api/canvas/session. Race-safe: if a saved session hydrates
  // first (images already present), both the up-front and post-await checks
  // bail, so a seed can never append onto or clobber a restored session.
  // `meta` lets a caller skip the dimension pre-load when it's already known.
  const seedImage = useCallback(async (url, label = "Image", meta = null) => {
    if (!url || stateRef.current.images.length) return;
    const m = meta?.width && meta?.height ? meta : await loadMeta(url);
    if (stateRef.current.images.length) return; // session won the race during the await
    setError(null);
    const entry = { id: nextId(), url, ...m, label, source: "imported", layers: [], crop: null };
    const next = { images: [entry], activeId: entry.id };
    stateRef.current = next;
    setState(next);
    clearTransient();
  }, [clearTransient]);

  // Switch the active image. Its layers/crop come along — they live on the image.
  const selectThumb = useCallback((entry) => {
    setError(null);
    if (stateRef.current.activeId === entry.id) {
      clearTransient();
      return;
    }
    clearTransient();
    commit((st) => ({ ...st, activeId: entry.id }));
  }, [commit, clearTransient]);

  // Go to a generated image's source. Reuse the entry if it's still there (by
  // url), otherwise re-add it.
  const selectOrAddBase = useCallback((base) => {
    if (!base?.url) return;
    const existing = stateRef.current.images.find((e) => e.url === base.url);
    if (existing) {
      selectThumb(existing);
      return;
    }
    setError(null);
    (async () => {
      const meta = await loadMeta(base.url);
      const entry = { id: nextId(), url: base.url, ...meta, label: base.label || "Image", source: "imported", layers: [], crop: null };
      clearTransient();
      commit((st) => ({ images: [...st.images, entry], activeId: entry.id }));
    })();
  }, [selectThumb, commit, clearTransient]);

  // Rename an image (in-memory label). Cosmetic — not an undo step.
  const renameImage = useCallback((id, name) => {
    const label = (name || "").trim();
    if (!label) return;
    const cur = stateRef.current;
    const next = { ...cur, images: cur.images.map((i) => (i.id === id ? { ...i, label } : i)) };
    stateRef.current = next;
    setState(next);
  }, []);

  // Remove an image from the strip; if it was active, fall back to the last one.
  const removeFromHistory = useCallback((entry) => {
    clearTransient();
    commit((st) => {
      const images = st.images.filter((e) => e.id !== entry.id);
      const activeId = st.activeId === entry.id ? (images[images.length - 1]?.id ?? null) : st.activeId;
      return { images, activeId };
    });
  }, [commit, clearTransient]);

  // Replace the whole studio with a restored session. Resets undo history and
  // continues ids past the restored max so new ids can't collide.
  const hydrate = useCallback((restored) => {
    const images = restored?.gallery || restored?.images || [];
    if (!images.length) return;
    const wantId = restored?.doc?.activeId || restored?.activeId;
    const activeId = images.some((i) => i.id === wantId) ? wantId : images[images.length - 1].id;
    const next = { images, activeId };
    stateRef.current = next;
    setState(next);
    setPast([]);
    setFuture([]);
    coalesceRef.current = null;
    clearTransient();
    const ids = images
      .flatMap((im) => [im, ...(im.layers || [])])
      .map((x) => parseInt(String(x?.id || "").replace(/\D/g, ""), 10))
      .filter((n) => !Number.isNaN(n));
    if (ids.length) idRef.current = Math.max(idRef.current, ...ids);
  }, [clearTransient]);

  // Seeding + restore are driven by the component (it owns the session fetch),
  // so the bare seed can't clobber an async-restored session.

  // ── AI edits ──────────────────────────────────────────────────────────────
  // POST a source bitmap (the component passes the flattened composite when the
  // active image has overlays/crop, else the base url), append the result as a new
  // image, and make it active. The edited image keeps its own layers, so the
  // pre-edit version stays available in the strip.
  const runEdit = useCallback(async (sourceUrl, body, label, { extra = {} } = {}) => {
    const cur = stateRef.current;
    const act = cur.images.find((i) => i.id === cur.activeId);
    if (!act || busyRef.current || !sourceUrl) return;
    setBusy("editing");
    setError(null);
    const lineage = { url: act.url, label: act.label, width: act.width, height: act.height };
    try {
      const { imageUrl, model, instruction } = await postJson("/api/canvas/edit", { imageUrl: sourceUrl, ...body });
      const meta = await loadMeta(imageUrl);
      // `instruction` is what the route actually sent the model — the record for
      // an op with no user prompt behind it (reshape). `extra` spreads last so a
      // prompt edit keeps the user's own words as its prompt, not the rewrite.
      const result = { id: nextId(), url: imageUrl, ...meta, label, source: "generated", model: model || null, base: lineage, layers: [], crop: null, prompt: instruction || null, ...extra };
      clearTransient();
      commit((st) => ({ images: [...st.images, result], activeId: result.id }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }, [commit, clearTransient]);

  // Reshape to an aspect ratio. The source goes to the model UNTOUCHED and the
  // model renders the new shape natively. It used to be padded out to the target
  // with flat gray first, which is what produced the seam: the model kept the
  // real pixels as a hard-edged rectangle and painted around them.
  //
  // The ask snaps to the nearest ratio the model actually renders, so the label
  // on the result is the shape of the file rather than the shape that was asked
  // for. Any ratio can be asked for; only some can be delivered.
  const applyReshape = useCallback(async (sourceUrl, ar) => {
    if (!stateRef.current.activeId || busyRef.current || !sourceUrl) return;
    const aspect = nearestModelAspect(ar);
    if (!aspect) return;
    return runEdit(sourceUrl, { action: "reshape", ratio: aspect }, `Reshaped ${aspect}`);
  }, [runEdit]);

  // Prompt edit — nano-banana localizes from the instruction. A typed reshape
  // ("change to 4:5", "make it square") routes to outpaint instead.
  //
  // `referenceUrl` is the optional second image the user attached in the panel.
  // It goes to the model alongside the source so "match this style" / "put this
  // product on the table" has something to point at. Reshape ignores it — an
  // outpaint fills empty canvas from the photo itself, and a second image there
  // just gives the model something else to paint in.
  const applyEdit = useCallback((sourceUrl, prompt, referenceUrl = null) => {
    const text = (prompt || "").trim();
    if (!text || !stateRef.current.activeId) return;
    const reshape = parseReshapeIntent(text);
    if (reshape) return applyReshape(sourceUrl, reshape.value);
    return runEdit(
      sourceUrl,
      { prompt: text, ...(referenceUrl ? { referenceImageUrl: referenceUrl } : {}) },
      "AI edit",
      { extra: { prompt: text } },
    );
  }, [runEdit, applyReshape]);

  // One-tap direct ops (upscale, remove background) — the route runs a dedicated
  // model. clarity-upscaler / birefnet can't be done via the prompt.
  const applyAction = useCallback((sourceUrl, action) => {
    const labels = { upscale: "Upscaled", remove_bg: "Background removed" };
    return runEdit(sourceUrl, { action }, labels[action] || "AI edit");
  }, [runEdit]);

  // ── Crop (non-destructive) ────────────────────────────────────────────────
  // Crop is a reversible rect on the active image — it never bakes a new bitmap.
  // Crop mode shows the full image with a frame (seeded from the current crop);
  // the clip applies on exit. The stage renders + exports the clipped view.
  const enterCrop = useCallback(() => {
    const act = stateRef.current.images.find((i) => i.id === stateRef.current.activeId);
    if (!act || busyRef.current) return;
    setError(null);
    setSelectedLayerId(null);
    if (act.crop) {
      setCropRect({ ...act.crop });
    } else {
      const width = Math.round(act.width * 0.9);
      const height = Math.round(act.height * 0.9);
      setCropRect({ x: Math.round((act.width - width) / 2), y: Math.round((act.height - height) / 2), width, height });
    }
    setMode("crop");
  }, []);

  // Preset the crop frame to an aspect ratio: the largest rect of that ratio that
  // fits, centered. ar = width/height; null = free (~90% inset).
  const setCropAspect = useCallback((ar) => {
    const act = stateRef.current.images.find((i) => i.id === stateRef.current.activeId);
    if (!act) return;
    let width;
    let height;
    if (!ar) {
      width = Math.round(act.width * 0.9);
      height = Math.round(act.height * 0.9);
    } else {
      width = act.width;
      height = width / ar;
      if (height > act.height) {
        height = act.height;
        width = height * ar;
      }
      width = Math.round(width);
      height = Math.round(height);
    }
    setCropRect({ x: Math.round((act.width - width) / 2), y: Math.round((act.height - height) / 2), width, height });
  }, []);

  // Cancel crop (Esc): leave the mode, keep the image's existing crop untouched.
  const cancelCrop = useCallback(() => {
    setMode("view");
    setCropRect(null);
  }, []);

  // Auto-commit on exit: store the frame as the active image's crop (one undo
  // step). A full-image frame clears the crop; an unchanged frame is a no-op.
  const exitCrop = useCallback(() => {
    const act = stateRef.current.images.find((i) => i.id === stateRef.current.activeId);
    const r = cropRect;
    setMode("view");
    setCropRect(null);
    if (!act || !r) return;
    const isFull = r.x <= 0.5 && r.y <= 0.5 && r.width >= act.width - 0.5 && r.height >= act.height - 0.5;
    const nextCrop = isFull ? null : { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
    if (JSON.stringify(act.crop || null) === JSON.stringify(nextCrop)) return;
    commitActive((im) => ({ ...im, crop: nextCrop }));
  }, [cropRect, commitActive]);

  // ── Overlay layers (live, editable, per image) ────────────────────────────
  const addText = useCallback(() => {
    const act = stateRef.current.images.find((i) => i.id === stateRef.current.activeId);
    if (!act || busyRef.current) return;
    setMode("view");
    setCropRect(null);
    const fontSize = Math.min(160, Math.max(24, Math.round(act.height * 0.06)));
    const width = Math.round(act.width * 0.6);
    const id = nextId();
    const layer = {
      id,
      type: "text",
      content: "Your text",
      transform: { x: Math.round((act.width - width) / 2), y: Math.round(act.height * 0.45), width, rotation: 0, scaleX: 1, scaleY: 1 },
      style: {
        // The brand's own type and ink when we know them. A new text layer used
        // to land as black Inter on an ad whose every other element came out of
        // the art director in the brand's palette, so the first thing anyone had
        // to do after adding text was restyle it.
        fontSize,
        fontFamily: brandStyleRef.current?.font || "Inter, sans-serif",
        fontWeight: "700",
        fontStyle: "normal",
        fill: brandStyleRef.current?.ink || "#1a1a1a",
        align: "center",
        lineHeight: 1.2,
        backgroundColor: null, backgroundOpacity: 1, borderColor: "#000000", borderWidth: 0, borderRadius: 0,
      },
      opacity: 1,
    };
    commitActive((im) => ({ ...im, layers: [...im.layers, layer] }));
    setSelectedLayerId(id);
  }, [commitActive]);

  const addShape = useCallback((shape) => {
    const act = stateRef.current.images.find((i) => i.id === stateRef.current.activeId);
    if (!act || busyRef.current) return;
    setMode("view");
    setCropRect(null);
    const width = Math.round(act.width * 0.3);
    const height = Math.round(act.height * 0.3);
    const id = nextId();
    const layer = {
      id,
      type: "shape",
      shape,
      transform: { x: Math.round((act.width - width) / 2), y: Math.round((act.height - height) / 2), width, height, rotation: 0, scaleX: 1, scaleY: 1 },
      style: { fill: "#6366f1", stroke: "#1a1a1a", strokeWidth: 0 },
      opacity: 1,
    };
    commitActive((im) => ({ ...im, layers: [...im.layers, layer] }));
    setSelectedLayerId(id);
  }, [commitActive]);

  const removeLayer = useCallback((id) => {
    if (!id) return;
    commitActive((im) => ({ ...im, layers: im.layers.filter((l) => l.id !== id) }));
    setSelectedLayerId((sel) => (sel === id ? null : sel));
  }, [commitActive]);

  const selectLayer = useCallback((id) => setSelectedLayerId(id), []);

  const updateLayerTransform = useCallback((id, transform) => {
    commitActive((im) => ({ ...im, layers: im.layers.map((l) => (l.id === id ? { ...l, transform: { ...l.transform, ...transform } } : l)) }));
  }, [commitActive]);
  const updateLayerStyle = useCallback((id, style) => {
    commitActive((im) => ({ ...im, layers: im.layers.map((l) => (l.id === id ? { ...l, style: { ...l.style, ...style } } : l)) }));
  }, [commitActive]);
  // Typing and the opacity slider fire continuously — coalesce each burst into a
  // single undo step keyed by the layer.
  const updateLayerText = useCallback((id, content) => {
    commitActive((im) => ({ ...im, layers: im.layers.map((l) => (l.id === id ? { ...l, content } : l)) }), { coalesce: `text:${id}` });
  }, [commitActive]);
  const updateLayerOpacity = useCallback((id, opacity) => {
    commitActive((im) => ({ ...im, layers: im.layers.map((l) => (l.id === id ? { ...l, opacity } : l)) }), { coalesce: `opacity:${id}` });
  }, [commitActive]);

  return {
    image, layers, crop, history, activeId: state.activeId, busy, error, mode, cropRect, selectedLayerId,
    addImage, seedImage, selectThumb, removeFromHistory, selectOrAddBase, renameImage, setError,
    hydrate, applyEdit, applyAction, applyReshape,
    undo, redo, canUndo, canRedo,
    enterCrop, setCropRect, setCropAspect, exitCrop, cancelCrop,
    addText, addShape, removeLayer, selectLayer,
    updateLayerTransform, updateLayerStyle, updateLayerText, updateLayerOpacity,
  };
}
