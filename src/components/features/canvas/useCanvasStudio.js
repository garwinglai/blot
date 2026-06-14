"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { cropImage, padToRatio } from "./imageOps";

// Instruction for the reshape outpaint. The padded image arrives with flat gray
// margins (see padToRatio); nano-banana extends the scene into them.
const OUTPAINT_INSTRUCTION =
  "Outpaint to fill the entire frame. The solid gray margins are empty canvas — " +
  "extend the existing photo into them, continuing the background, textures, lighting, " +
  "and perspective so the result looks like one uncropped photograph. Keep the original " +
  "subject exactly as-is, unmoved and unaltered. Add no new objects, people, text, logos, or borders.";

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
 * State for the Canvas studio: the active image, a history of images (every one
 * the user added + every edit), and the AI edit call. Editing is a single path —
 * a natural-language instruction sent to nano-banana, which localizes the change
 * itself (no masks, no region tools). Adding an image appends to history and
 * makes it active; clicking a thumbnail makes it active. In-memory only — "Save
 * to Assets" persists.
 */
export default function useCanvasStudio(seedImageUrl) {
  const [image, setImage] = useState(null); // active entry { id, url, width, height, label }
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState(null); // null | "editing"
  const [error, setError] = useState(null);
  const [mode, setMode] = useState("view"); // "view" | "crop"
  const [cropRect, setCropRect] = useState(null); // { x, y, width, height } in image px
  const [layers, setLayers] = useState([]); // overlay layers (text now; shapes next)
  const [selectedLayerId, setSelectedLayerId] = useState(null);
  const idRef = useRef(0);
  const nextId = () => `c${(idRef.current += 1)}`;

  // Leaving an image (switch / remove / new edit / flatten) drops every
  // in-progress tool and overlay — they belong to the image you were on.
  const resetTools = useCallback(() => {
    setMode("view");
    setCropRect(null);
    setLayers([]);
    setSelectedLayerId(null);
  }, []);

  // Append an image to the history and make it active (does NOT reset history),
  // so the user can stack multiple source images and switch between them.
  const addImage = useCallback(async (url, label = "Image") => {
    setError(null);
    resetTools();
    const meta = await loadMeta(url);
    const entry = { id: nextId(), url, ...meta, label, source: "imported" };
    setImage(entry);
    setHistory((h) => [...h, entry]);
  }, [resetTools]);

  // Rename an image (in-memory label). Updates both the active image and its
  // history entry so the thumbnail and details stay in sync. Session-only.
  const renameImage = useCallback((id, name) => {
    const label = (name || "").trim();
    if (!label) return;
    setImage((img) => (img && img.id === id ? { ...img, label } : img));
    setHistory((h) => h.map((e) => (e.id === id ? { ...e, label } : e)));
  }, []);

  // Seed from the panel (e.g. "Edit in Canvas" from Assets) on first arrival.
  // Guard on the url so it seeds once per distinct seed (and survives StrictMode's
  // double-invoked effects) instead of appending a duplicate.
  const seededRef = useRef(null);
  useEffect(() => {
    if (seedImageUrl && seededRef.current !== seedImageUrl) {
      seededRef.current = seedImageUrl;
      addImage(seedImageUrl, "Original");
    }
  }, [seedImageUrl, addImage]);

  const selectThumb = useCallback((entry) => {
    setError(null);
    resetTools();
    setImage(entry);
  }, [resetTools]);

  // Go to a generated image's base. If that source is still in history, just
  // make it active; if it was removed, re-add it (matched by url, not id).
  const selectOrAddBase = useCallback((base) => {
    if (!base?.url) return;
    const existing = history.find((e) => e.url === base.url);
    if (existing) {
      selectThumb(existing);
      return;
    }
    setError(null);
    resetTools();
    const entry = {
      id: nextId(), url: base.url, width: base.width, height: base.height,
      label: base.label || "Image", source: "imported",
    };
    setImage(entry);
    setHistory((h) => [...h, entry]);
  }, [history, selectThumb, resetTools]);

  const removeFromHistory = useCallback((entry) => {
    const next = history.filter((e) => e.id !== entry.id);
    setHistory(next);
    if (image?.id === entry.id) {
      resetTools();
      setImage(next[next.length - 1] || null);
    }
  }, [history, image, resetTools]);

  // Core: POST a request derived from the active image, append the result to
  // history, and make it active. Both the prompt path (applyEdit) and the
  // one-tap ops (applyAction) are just different request bodies + labels.
  const runEdit = useCallback(async (body, label, extra = {}) => {
    if (!image || busy) return;
    setBusy("editing");
    setError(null);
    const base = { url: image.url, label: image.label, width: image.width, height: image.height };
    try {
      const { imageUrl, model } = await postJson("/api/canvas/edit", { imageUrl: image.url, ...body });
      const meta = await loadMeta(imageUrl);
      const entry = {
        id: nextId(), url: imageUrl, ...meta, label,
        source: "generated", model: model || null, base, ...extra,
      };
      resetTools();
      setImage(entry);
      setHistory((h) => [...h, entry]);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }, [image, busy, resetTools]);

  // Prompt edit — whole-image, nano-banana localizes from the instruction.
  const applyEdit = useCallback((prompt) => {
    if (!prompt.trim() || !image) return;
    return runEdit({ prompt }, `Edit ${history.length}`, { prompt: prompt.trim() });
  }, [runEdit, image, history.length]);

  // One-tap direct ops (upscale, remove background) — no prompt; the route runs
  // a dedicated model. clarity-upscaler / birefnet can't be done via the prompt.
  const applyAction = useCallback((action) => {
    const labels = { upscale: "Upscaled", remove_bg: "Background removed" };
    return runEdit({ action }, labels[action] || `Edit ${history.length}`);
  }, [runEdit, history.length]);

  // Reshape to an ad aspect ratio via AI outpaint: pad the image to the target
  // ratio (deterministic, never crops) then let nano-banana fill the new space.
  // Sends the padded canvas as the source — runEdit's body.imageUrl overrides
  // the original, and base lineage still points at the pre-reshape image.
  const applyReshape = useCallback(async (ar, label) => {
    if (!image || busy || !ar) return;
    let padded;
    try {
      padded = await padToRatio(image.url, ar);
    } catch {
      setError("Couldn't reshape that image.");
      return;
    }
    return runEdit({ imageUrl: padded, prompt: OUTPAINT_INSTRUCTION }, `Reshaped ${label}`);
  }, [image, busy, runEdit]);

  // ── Crop (deterministic, client-side) ────────────────────────────────────
  // Enter crop mode with the frame inset to ~90%, centered — so the resize
  // handles are clearly grabbable and it reads as "drag the edges to crop".
  const enterCrop = useCallback(() => {
    if (!image || busy) return;
    resetTools(); // crop is exclusive — drop any pending text/shape overlays
    setError(null);
    const width = Math.round(image.width * 0.9);
    const height = Math.round(image.height * 0.9);
    setCropRect({ x: Math.round((image.width - width) / 2), y: Math.round((image.height - height) / 2), width, height });
    setMode("crop");
  }, [image, busy, resetTools]);

  // Preset the crop frame to an aspect ratio: the largest rect of that ratio
  // that fits, centered. ar = width/height; null = free (reset to ~90% inset).
  // The user can still drag the frame and must Apply to commit.
  const setCropAspect = useCallback((ar) => {
    if (!image) return;
    let width;
    let height;
    if (!ar) {
      width = Math.round(image.width * 0.9);
      height = Math.round(image.height * 0.9);
    } else {
      width = image.width;
      height = width / ar;
      if (height > image.height) {
        height = image.height;
        width = height * ar;
      }
      width = Math.round(width);
      height = Math.round(height);
    }
    setCropRect({ x: Math.round((image.width - width) / 2), y: Math.round((image.height - height) / 2), width, height });
  }, [image]);

  // Apply the crop: produce the cropped image locally and append it to history.
  const commitCrop = useCallback(async () => {
    if (!image || !cropRect || busy) return;
    const base = { url: image.url, label: image.label, width: image.width, height: image.height };
    setBusy("editing");
    setError(null);
    try {
      const url = await cropImage(image.url, cropRect);
      const meta = await loadMeta(url);
      const entry = { id: nextId(), url, ...meta, label: "Cropped", source: "edited", base };
      resetTools();
      setImage(entry);
      setHistory((h) => [...h, entry]);
    } catch {
      setError("Couldn't crop that image.");
    } finally {
      setBusy(null);
    }
  }, [image, cropRect, busy, resetTools]);

  // ── Overlay layers: Text (deterministic, flattened on apply) ──────────────
  // Add a text layer centered on the image. Sizes/positions are in image px so
  // they flatten 1:1. fontSize scales with the image so it's legible at any res.
  const addText = useCallback(() => {
    if (!image || busy) return;
    setMode("view");
    setCropRect(null);
    const fontSize = Math.min(160, Math.max(24, Math.round(image.height * 0.06)));
    const width = Math.round(image.width * 0.6);
    const id = nextId();
    const layer = {
      id,
      type: "text",
      content: "Your text",
      transform: {
        x: Math.round((image.width - width) / 2),
        y: Math.round(image.height * 0.45),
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
    setLayers((ls) => [...ls, layer]);
    setSelectedLayerId(id);
  }, [image, busy]);

  // Add a shape layer ("rect" | "ellipse") centered on the image, ~30% of it.
  const addShape = useCallback((shape) => {
    if (!image || busy) return;
    setMode("view");
    setCropRect(null);
    const width = Math.round(image.width * 0.3);
    const height = Math.round(image.height * 0.3);
    const id = nextId();
    const layer = {
      id,
      type: "shape",
      shape,
      transform: {
        x: Math.round((image.width - width) / 2),
        y: Math.round((image.height - height) / 2),
        width,
        height,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
      style: { fill: "#6366f1", stroke: "#1a1a1a", strokeWidth: 0 },
      opacity: 1,
    };
    setLayers((ls) => [...ls, layer]);
    setSelectedLayerId(id);
  }, [image, busy]);

  const selectLayer = useCallback((id) => setSelectedLayerId(id), []);
  const updateLayerTransform = useCallback((id, transform) => {
    setLayers((ls) => ls.map((l) => (l.id === id ? { ...l, transform: { ...l.transform, ...transform } } : l)));
  }, []);
  const updateLayerStyle = useCallback((id, style) => {
    setLayers((ls) => ls.map((l) => (l.id === id ? { ...l, style: { ...l.style, ...style } } : l)));
  }, []);
  const updateLayerText = useCallback((id, content) => {
    setLayers((ls) => ls.map((l) => (l.id === id ? { ...l, content } : l)));
  }, []);
  const updateLayerOpacity = useCallback((id, opacity) => {
    setLayers((ls) => ls.map((l) => (l.id === id ? { ...l, opacity } : l)));
  }, []);

  // Flatten: take an already-rendered composite (base + overlays, produced by the
  // stage at native resolution) and append it to history as a new edited image.
  const addEdited = useCallback(async (url, label) => {
    if (!image || !url) return;
    const base = { url: image.url, label: image.label, width: image.width, height: image.height };
    const meta = await loadMeta(url);
    const entry = { id: nextId(), url, ...meta, label, source: "edited", base };
    resetTools();
    setImage(entry);
    setHistory((h) => [...h, entry]);
  }, [image, resetTools]);

  return {
    image, history, busy, error, mode, cropRect, layers, selectedLayerId,
    addImage, selectThumb, removeFromHistory, applyEdit, applyAction, applyReshape,
    selectOrAddBase, renameImage, setError,
    enterCrop, setCropRect, setCropAspect, commitCrop, cancelTool: resetTools,
    addText, addShape, selectLayer, updateLayerTransform, updateLayerStyle, updateLayerText,
    updateLayerOpacity, addEdited,
  };
}
