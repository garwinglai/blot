"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { cropImage, padToRatio } from "./imageOps";
import { parseReshapeIntent } from "./reshapeIntent";

// Instruction for the reshape outpaint. The padded image arrives with flat gray
// margins (see padToRatio); nano-banana extends the scene into them.
const OUTPAINT_INSTRUCTION =
  "Outpaint to fill the entire frame. The solid gray margins are empty canvas — " +
  "extend the existing photo into them, continuing the background, textures, lighting, " +
  "and perspective so the result looks like one uncropped photograph. Keep the original " +
  "subject exactly as-is, unmoved and unaltered. Add no new objects, people, text, logos, or borders.";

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
 * State for the Canvas studio. The editable surface is a live "document" —
 * doc = { base, layers } — where base is the flat bitmap and layers are text /
 * shape overlays that stay editable (no "Apply"). Every change funnels through
 * commit(), which drives one undo/redo stack. Overlays are only flattened into
 * pixels at two moments, handled by the component: an AI edit (the composite is
 * sent so the model sees what the user sees) and export. Separately, `gallery`
 * is the strip of bitmap versions (imports + AI / crop / reshape results) the
 * user can jump between. In-memory only — "Save to Assets" persists.
 */
export default function useCanvasStudio(seedImageUrl) {
  const [doc, setDoc] = useState(null); // { base, layers }
  const [past, setPast] = useState([]); // undo snapshots of doc
  const [future, setFuture] = useState([]); // redo snapshots of doc
  const [gallery, setGallery] = useState([]); // bitmap versions for the strip
  const [busy, setBusy] = useState(null); // null | "editing"
  const [error, setError] = useState(null);
  const [mode, setMode] = useState("view"); // "view" | "crop" (transient, not undone)
  const [cropRect, setCropRect] = useState(null); // { x, y, width, height } in image px
  const [selectedLayerId, setSelectedLayerId] = useState(null);

  const docRef = useRef(null); // synchronous mirror of doc for commit/undo
  const busyRef = useRef(null);
  const coalesceRef = useRef(null); // merges a continuous gesture into one undo step
  const idRef = useRef(0);
  const nextId = () => `c${(idRef.current += 1)}`;
  useEffect(() => { busyRef.current = busy; }, [busy]);

  const image = doc?.base ?? null; // public name kept for the component/stage
  const layers = doc?.layers ?? [];

  // Transient UI reset (NOT part of the doc / undo): exit crop + drop selection.
  const clearTransient = useCallback(() => {
    setMode("view");
    setCropRect(null);
    setSelectedLayerId(null);
  }, []);

  // The single funnel for every doc change. Pushes the pre-change doc onto the
  // undo stack and clears redo — unless `coalesce` matches the previous change,
  // in which case it folds into that step (so a drag or a typing burst is one
  // undo, not dozens).
  const commit = useCallback((next, { coalesce = null } = {}) => {
    const cur = docRef.current;
    const nextDoc = typeof next === "function" ? next(cur) : next;
    if (!nextDoc) return;
    const merge = coalesce && coalesceRef.current === coalesce;
    docRef.current = nextDoc;
    setDoc(nextDoc);
    if (!merge) {
      if (cur) setPast((p) => (p.length >= UNDO_CAP ? [...p.slice(p.length - UNDO_CAP + 1), cur] : [...p, cur]));
      setFuture((f) => (f.length ? [] : f));
    }
    coalesceRef.current = coalesce;
  }, []);

  const undo = useCallback(() => {
    if (busyRef.current || past.length === 0) return;
    const prev = past[past.length - 1];
    const cur = docRef.current;
    docRef.current = prev;
    setDoc(prev);
    setPast(past.slice(0, -1));
    setFuture((f) => [cur, ...f]);
    coalesceRef.current = null;
    clearTransient();
  }, [past, clearTransient]);

  const redo = useCallback(() => {
    if (busyRef.current || future.length === 0) return;
    const nextDoc = future[0];
    const cur = docRef.current;
    docRef.current = nextDoc;
    setDoc(nextDoc);
    setFuture(future.slice(1));
    setPast((p) => [...p, cur]);
    coalesceRef.current = null;
    clearTransient();
  }, [future, clearTransient]);

  const canUndo = past.length > 0;
  const canRedo = future.length > 0;

  // ── Gallery (bitmap versions) ─────────────────────────────────────────────
  // Append an imported image: new gallery entry + load it as the live doc.
  const addImage = useCallback(async (url, label = "Image") => {
    setError(null);
    const meta = await loadMeta(url);
    const entry = { id: nextId(), url, ...meta, label, source: "imported" };
    setGallery((g) => [...g, entry]);
    clearTransient();
    commit({ base: entry, layers: [] });
  }, [commit, clearTransient]);

  // Load a gallery version as the live doc (empty layers — overlays belong to the
  // image they were on). No-op when it's already the active base.
  const selectThumb = useCallback((entry) => {
    setError(null);
    if (docRef.current?.base?.id === entry.id) {
      clearTransient();
      return;
    }
    clearTransient();
    commit({ base: entry, layers: [] });
  }, [commit, clearTransient]);

  // Go to a generated image's source. Reuse the gallery entry if it's still
  // there (matched by url), otherwise re-add it.
  const selectOrAddBase = useCallback((base) => {
    if (!base?.url) return;
    const existing = gallery.find((e) => e.url === base.url);
    if (existing) {
      selectThumb(existing);
      return;
    }
    setError(null);
    (async () => {
      const meta = await loadMeta(base.url);
      const entry = { id: nextId(), url: base.url, ...meta, label: base.label || "Image", source: "imported" };
      setGallery((g) => [...g, entry]);
      clearTransient();
      commit({ base: entry, layers: [] });
    })();
  }, [gallery, selectThumb, commit, clearTransient]);

  // Rename a version (in-memory label). Cosmetic — not an undo step.
  const renameImage = useCallback((id, name) => {
    const label = (name || "").trim();
    if (!label) return;
    setGallery((g) => g.map((e) => (e.id === id ? { ...e, label } : e)));
    const d = docRef.current;
    if (d?.base?.id === id) {
      const nd = { ...d, base: { ...d.base, label } };
      docRef.current = nd;
      setDoc(nd);
    }
  }, []);

  // Remove a version from the strip. Housekeeping only — leaves the live doc
  // alone, so the canvas keeps working even if its thumbnail is removed.
  const removeFromHistory = useCallback((entry) => {
    setGallery((g) => g.filter((e) => e.id !== entry.id));
  }, []);

  // Seed from the panel (e.g. "Edit in Canvas" from Assets) on first arrival.
  // Guard on the url so it seeds once (and survives StrictMode's double effects).
  const seededRef = useRef(null);
  useEffect(() => {
    if (seedImageUrl && seededRef.current !== seedImageUrl) {
      seededRef.current = seedImageUrl;
      addImage(seedImageUrl, "Original");
    }
  }, [seedImageUrl, addImage]);

  // ── AI edits ──────────────────────────────────────────────────────────────
  // Core: POST a source bitmap (the component passes the flattened composite when
  // overlays exist, else the base url), append the result as a new version, and
  // make it the live doc with empty layers (overlays consumed into pixels). When
  // overlays were flattened, the pre-edit composite is also kept in the gallery
  // so the user can jump back to "their image with text, before AI".
  const runEdit = useCallback(async (sourceUrl, body, label, { extra = {}, source } = {}) => {
    const cur = docRef.current;
    if (!cur || busyRef.current || !sourceUrl) return;
    setBusy("editing");
    setError(null);
    const lineage = { url: cur.base.url, label: cur.base.label, width: cur.base.width, height: cur.base.height };
    try {
      const { imageUrl, model } = await postJson("/api/canvas/edit", { imageUrl: sourceUrl, ...body });
      if (source?.hadLayers && source?.compositeUrl) {
        const cmeta = await loadMeta(source.compositeUrl);
        setGallery((g) => [...g, { id: nextId(), url: source.compositeUrl, ...cmeta, label: `${cur.base.label} (with text)`, source: "edited", base: lineage }]);
      }
      const meta = await loadMeta(imageUrl);
      const resultBase = { id: nextId(), url: imageUrl, ...meta, label, source: "generated", model: model || null, base: lineage, ...extra };
      setGallery((g) => [...g, resultBase]);
      clearTransient();
      commit({ base: resultBase, layers: [] });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }, [commit, clearTransient]);

  // Reshape to an aspect ratio via AI outpaint: pad the source to the target ratio
  // (deterministic, never crops) then let nano-banana fill the new space.
  const applyReshape = useCallback(async (sourceUrl, ar, label, source) => {
    if (!docRef.current || busyRef.current || !ar || !sourceUrl) return;
    let padded;
    try {
      padded = await padToRatio(sourceUrl, ar);
    } catch {
      setError("Couldn't reshape that image.");
      return;
    }
    return runEdit(padded, { prompt: OUTPAINT_INSTRUCTION }, `Reshaped ${label}`, { source });
  }, [runEdit]);

  // Prompt edit — nano-banana localizes from the instruction. A typed reshape
  // ("change to 4:5", "make it square") routes to outpaint instead.
  const applyEdit = useCallback((sourceUrl, prompt, source) => {
    const text = (prompt || "").trim();
    if (!text || !docRef.current) return;
    const reshape = parseReshapeIntent(text);
    if (reshape) return applyReshape(sourceUrl, reshape.value, reshape.label, source);
    return runEdit(sourceUrl, { prompt: text }, "AI edit", { extra: { prompt: text }, source });
  }, [runEdit, applyReshape]);

  // One-tap direct ops (upscale, remove background) — the route runs a dedicated
  // model. clarity-upscaler / birefnet can't be done via the prompt.
  const applyAction = useCallback((sourceUrl, action, source) => {
    const labels = { upscale: "Upscaled", remove_bg: "Background removed" };
    return runEdit(sourceUrl, { action }, labels[action] || "AI edit", { source });
  }, [runEdit]);

  // ── Crop (deterministic, client-side) ─────────────────────────────────────
  const enterCrop = useCallback(() => {
    const b = docRef.current?.base;
    if (!b || busyRef.current) return;
    setError(null);
    setSelectedLayerId(null);
    const width = Math.round(b.width * 0.9);
    const height = Math.round(b.height * 0.9);
    setCropRect({ x: Math.round((b.width - width) / 2), y: Math.round((b.height - height) / 2), width, height });
    setMode("crop");
  }, []);

  // Preset the crop frame to an aspect ratio: the largest rect of that ratio that
  // fits, centered. ar = width/height; null = free (~90% inset).
  const setCropAspect = useCallback((ar) => {
    const b = docRef.current?.base;
    if (!b) return;
    let width;
    let height;
    if (!ar) {
      width = Math.round(b.width * 0.9);
      height = Math.round(b.height * 0.9);
    } else {
      width = b.width;
      height = width / ar;
      if (height > b.height) {
        height = b.height;
        width = height * ar;
      }
      width = Math.round(width);
      height = Math.round(height);
    }
    setCropRect({ x: Math.round((b.width - width) / 2), y: Math.round((b.height - height) / 2), width, height });
  }, []);

  const cancelCrop = useCallback(() => {
    setMode("view");
    setCropRect(null);
  }, []);

  // Apply the crop: produce the cropped base locally, translate overlays into the
  // new coordinate space (so they stay editable), and commit as one undo step.
  const commitCrop = useCallback(async () => {
    const cur = docRef.current;
    if (!cur || !cropRect || busyRef.current) return;
    setBusy("editing");
    setError(null);
    const lineage = { url: cur.base.url, label: cur.base.label, width: cur.base.width, height: cur.base.height };
    try {
      const url = await cropImage(cur.base.url, cropRect);
      const meta = await loadMeta(url);
      const croppedBase = { id: nextId(), url, ...meta, label: "Cropped", source: "edited", base: lineage };
      const movedLayers = cur.layers.map((l) => ({
        ...l,
        transform: { ...l.transform, x: l.transform.x - cropRect.x, y: l.transform.y - cropRect.y },
      }));
      setGallery((g) => [...g, croppedBase]);
      setMode("view");
      setCropRect(null);
      setSelectedLayerId(null);
      commit({ base: croppedBase, layers: movedLayers });
    } catch {
      setError("Couldn't crop that image.");
    } finally {
      setBusy(null);
    }
  }, [cropRect, commit]);

  // ── Overlay layers (live, editable) ───────────────────────────────────────
  // Add a text layer centered on the image. Sizes/positions are in image px so
  // they flatten 1:1. fontSize scales with the image so it's legible at any res.
  const addText = useCallback(() => {
    const b = docRef.current?.base;
    if (!b || busyRef.current) return;
    setMode("view");
    setCropRect(null);
    const fontSize = Math.min(160, Math.max(24, Math.round(b.height * 0.06)));
    const width = Math.round(b.width * 0.6);
    const id = nextId();
    const layer = {
      id,
      type: "text",
      content: "Your text",
      transform: {
        x: Math.round((b.width - width) / 2),
        y: Math.round(b.height * 0.45),
        width,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
      style: {
        fontSize, fontFamily: "Inter, sans-serif", fontWeight: "700", fontStyle: "normal",
        fill: "#1a1a1a", align: "center", lineHeight: 1.2,
        // Background box — off until the user sets a color / border.
        backgroundColor: null, backgroundOpacity: 1, borderColor: "#000000", borderWidth: 0, borderRadius: 0,
      },
      opacity: 1,
    };
    commit((cur) => (cur ? { ...cur, layers: [...cur.layers, layer] } : cur));
    setSelectedLayerId(id);
  }, [commit]);

  // Add a shape layer ("rect" | "ellipse") centered on the image, ~30% of it.
  const addShape = useCallback((shape) => {
    const b = docRef.current?.base;
    if (!b || busyRef.current) return;
    setMode("view");
    setCropRect(null);
    const width = Math.round(b.width * 0.3);
    const height = Math.round(b.height * 0.3);
    const id = nextId();
    const layer = {
      id,
      type: "shape",
      shape,
      transform: {
        x: Math.round((b.width - width) / 2),
        y: Math.round((b.height - height) / 2),
        width,
        height,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
      style: { fill: "#6366f1", stroke: "#1a1a1a", strokeWidth: 0 },
      opacity: 1,
    };
    commit((cur) => (cur ? { ...cur, layers: [...cur.layers, layer] } : cur));
    setSelectedLayerId(id);
  }, [commit]);

  const removeLayer = useCallback((id) => {
    if (!id) return;
    commit((cur) => (cur ? { ...cur, layers: cur.layers.filter((l) => l.id !== id) } : cur));
    setSelectedLayerId((sel) => (sel === id ? null : sel));
  }, [commit]);

  const selectLayer = useCallback((id) => setSelectedLayerId(id), []);

  const updateLayerTransform = useCallback((id, transform) => {
    commit((cur) => (cur ? { ...cur, layers: cur.layers.map((l) => (l.id === id ? { ...l, transform: { ...l.transform, ...transform } } : l)) } : cur));
  }, [commit]);
  const updateLayerStyle = useCallback((id, style) => {
    commit((cur) => (cur ? { ...cur, layers: cur.layers.map((l) => (l.id === id ? { ...l, style: { ...l.style, ...style } } : l)) } : cur));
  }, [commit]);
  // Typing and the opacity slider fire continuously — coalesce each burst into a
  // single undo step keyed by the layer.
  const updateLayerText = useCallback((id, content) => {
    commit((cur) => (cur ? { ...cur, layers: cur.layers.map((l) => (l.id === id ? { ...l, content } : l)) } : cur), { coalesce: `text:${id}` });
  }, [commit]);
  const updateLayerOpacity = useCallback((id, opacity) => {
    commit((cur) => (cur ? { ...cur, layers: cur.layers.map((l) => (l.id === id ? { ...l, opacity } : l)) } : cur), { coalesce: `opacity:${id}` });
  }, [commit]);

  return {
    image, layers, history: gallery, busy, error, mode, cropRect, selectedLayerId,
    addImage, selectThumb, removeFromHistory, selectOrAddBase, renameImage, setError,
    applyEdit, applyAction, applyReshape,
    undo, redo, canUndo, canRedo,
    enterCrop, setCropRect, setCropAspect, commitCrop, cancelCrop,
    addText, addShape, removeLayer, selectLayer,
    updateLayerTransform, updateLayerStyle, updateLayerText, updateLayerOpacity,
  };
}
